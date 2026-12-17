// GET/POST/DELETE /api/link-licence — attach/detach a licence key
// to a Clerk account. DELETE (or POST {action:"unlink"}) frees the
// seat: clears licence_key_hash + tier on the users row; any
// subscription/pass entitlement is untouched (separate rows).
//
// WHY: a licence key bought on Paddle is just a string. A signed-in
// user posts it here; the Function verifies the Clerk session, verifies
// the key, and stores the link in D1 so the tier follows the account
// across devices. The licence key still works on its own (paste it on
// any device) — linking is a convenience, not a requirement.
//
// AUTH: shared _lib/clerk-session.js — RS256 signature verified
// against Clerk JWKS, then session-active via Backend API.
//
// KEY VERIFICATION: the shared verifier in
// functions/_lib/verify-key.js (DP1 HMAC-SHA256, mirroring
// licence.py / licence.js, secret from env LICENCE_SECRET; DP2
// Ed25519 via functions/_lib/dp2.js against env
// LICENCE_ED25519_PUBLIC_KEY, SPKI DER base64 — the same public
// key as functions/api/licence-check.js uses). See
// docs/clerk-auth.md §5.
//
// D1 SCHEMA (create it first — see docs/clerk-auth.md §4):
//   CREATE TABLE IF NOT EXISTS users (
//     clerk_user_id TEXT PRIMARY KEY,
//     email TEXT NOT NULL,
//     licence_key_hash TEXT,
//     tier TEXT NOT NULL DEFAULT 'free',
//     created_at INTEGER NOT NULL,
//     updated_at INTEGER NOT NULL
//   );
//   CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
// The Paddle webhook agent owns the `licences` table (key_hash,
// email, tier, seats...). The join between the two tables is the
// SHA-256 hex of the full licence key — the raw key is never stored
// here, only its hash. If D1 is not bound yet, this endpoint answers
// 503 with a clear message instead of failing obscurely.
//
// PRIVACY: only the Clerk user id, the email Clerk reports, the key
// hash and the tier are stored. No searched handles, no results.
import { keyHash } from "../_lib/dp2.js";
import { verifyLicenceKey } from "../_lib/verify-key.js";
import {
  SUSPENDED_ERROR, isUserSuspended, suspensionForKey,
} from "../_lib/suspension.js";
import { effectiveTier, maxTier } from "../_lib/subscription.js";
import { activePass, claimPasses, passState } from "../_lib/passes.js";
import { tierSeats } from "../_lib/stripe-tier.js";
import { checkRateLimit } from "../_lib/rate-limit.js";
import { verifyClerkSession, bearerToken } from "../_lib/clerk-session.js";
import { seatMembership } from "../_lib/seats.js";

/* Seats (pricing.yaml: Studio/Bundle 5, everything else 1): a
 * licence key may be linked to at most `seats` distinct Clerk
 * accounts. The licences row's seats column is authoritative
 * when present; a DP2 key with no row (minted before the webhook
 * recorded it) falls back to the tier default. DP1 keys are
 * demo/local keys — always 1 seat, whatever tier they claim, so
 * a shared demo key cannot multi-link. Counting is distinct
 * clerk_user_id in users for this key hash; re-linking an
 * account already on the key never needs a new seat. Read
 * failures degrade to used:0 (never block a link on a count
 * error — the upsert below is the real write). */
async function seatState(env, hash, tier, scheme, userId) {
  let included = scheme === "DP1" ? 1 : tierSeats(tier);
  try {
    const row = await env.DB.prepare(
      "SELECT seats FROM licences WHERE key_hash = ?"
    ).bind(hash).first();
    if (scheme !== "DP1" && row && Number(row.seats) > 0) included = Number(row.seats);
  } catch (e) { /* no licences table/row: tier default stands */ }
  let used = 0;
  let mine = false;
  try {
    const c = await env.DB.prepare(
      `SELECT COUNT(DISTINCT clerk_user_id) AS used,
              SUM(CASE WHEN clerk_user_id = ? THEN 1 ELSE 0 END) AS mine
       FROM users WHERE licence_key_hash = ?`
    ).bind(userId, hash).first();
    if (c) {
      used = Number(c.used) || 0;
      mine = Number(c.mine) > 0;
    }
  } catch (e) { /* count unavailable: allow, see header note */ }
  return { used, included, mine };
}

/* Subscription state for the dashboard (migration 0006). Guest
 * purchases carry email only — claim them onto this account on
 * first signed-in read (mirror of claimPendingCredits), then
 * report the entitled subscription, if any. Missing table
 * (pre-0006) degrades to null, never an error. */
async function subscriptionState(env, session, licenceTier) {
  try {
    if (session.email) {
      await env.DB.prepare(
        `UPDATE subscriptions SET clerk_user_id = ?, updated_at = ?
         WHERE clerk_user_id IS NULL AND lower(email) = lower(?)`
      ).bind(session.userId, Math.floor(Date.now() / 1000), session.email).run();
    }
    const eff = await effectiveTier(env.DB, {
      clerkUserId: session.userId, email: session.email, licenceTier,
    });
    const row = eff && eff.subscription;
    // Pass state (#34, migration 0007): claim guest passes, then
    // the live pass (if any) joins the effective-tier max. A
    // missing passes table degrades to pass:null (activePass
    // already tolerates it; claimPasses no-ops).
    await claimPasses(env.DB, { clerkUserId: session.userId, email: session.email });
    const pass = await activePass(env.DB, {
      clerkUserId: session.userId, email: session.email,
    });
    // Seat membership (§2.3): invited onto a Studio owner's
    // pool — claims the invite for this account on read.
    const member = await seatMembership(env.DB, {
      clerkUserId: session.userId, email: session.email }, { claim: true });
    const seat = member ? { tier: "studio", status: member.status,
      owner_email: member.owner_email } : null;
    const effective = maxTier(
      maxTier(eff ? eff.tier : licenceTier, pass ? pass.tier : "free"),
      member ? "studio" : "free");
    // No entitled subscription: still report the latest row so the
    // dashboard can say "canceled / past_due / ended" instead of
    // silently showing Free. auth.js subscriptionTier() applies
    // the same entitlement windows client-side, so an ended row
    // grants no caps.
    let shown = row;
    if (!shown) {
      try {
        shown = await env.DB.prepare(
          `SELECT tier, status, billing_period, current_period_end,
                  cancel_at_period_end, grace_until
           FROM subscriptions
           WHERE clerk_user_id = ? OR (clerk_user_id IS NULL AND lower(email) = lower(?))
           ORDER BY updated_at DESC LIMIT 1`
        ).bind(session.userId, session.email || "").first();
      } catch (e) { shown = null; }
    }
    if (!shown) {
      return { effective_tier: effective, subscription: null, pass: passState(pass), seat };
    }
    const row2 = shown;
    return {
      effective_tier: effective,
      subscription: {
        tier: row2.tier,
        status: row2.status,
        billing_period: row2.billing_period,
        current_period_end: row2.current_period_end,
        cancel_at_period_end: !!row2.cancel_at_period_end,
        grace_until: row2.grace_until || null,
      },
      pass: passState(pass), seat,
    };
  } catch (e) {
    return { effective_tier: licenceTier, subscription: null, pass: null, seat: null };
  }
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { "content-type": "application/json" },
  });
}

/* Unlink: free this account's seat. Idempotent — unlinking an
 * account with nothing linked is ok:true, already_unlinked. */
async function unlinkLicence(env, session) {
  const row = await env.DB.prepare(
    "SELECT tier, licence_key_hash FROM users WHERE clerk_user_id = ?"
  ).bind(session.userId).first();
  const sub = await subscriptionState(env, session, "free");
  const state = { effective_tier: sub.effective_tier,
    subscription: sub.subscription, pass: sub.pass, seat: sub.seat || null };
  if (!row || !row.licence_key_hash) {
    return json({ ok: true, linked: false, already_unlinked: true, ...state });
  }
  await env.DB.prepare(
    `UPDATE users SET licence_key_hash = NULL, tier = 'free',
       updated_at = ? WHERE clerk_user_id = ?`
  ).bind(Math.floor(Date.now() / 1000), session.userId).run();
  return json({ ok: true, linked: false, unlinked_tier: row.tier, ...state });
}

export async function onRequest(context) {
  const { request, env } = context;
  const limited = await checkRateLimit(env, request,
    { tier: "free", source: "anonymous" }, undefined, "auth");
  if (limited) return json({ error: limited.body.error }, 429);
  try {
    if (!env || !env.DB) {
      return json({ error: "D1 database not configured yet (DB binding) — see docs/clerk-auth.md §4" }, 503);
    }
    const token = bearerToken(request);
    if (!token) return json({ error: "sign in first — no session token sent" }, 401);
    const session = await verifyClerkSession(env, token);

    // Suspension (migration 0009): a suspended account gets
    // neither its linked tier nor a new link. Checked by Clerk id
    // AND email, so a pre-emptive email ban bites here too.
    if (await isUserSuspended(env.DB, {
      clerkUserId: session.userId, email: session.email,
    })) {
      return json({ ok: false, error: SUSPENDED_ERROR }, 403);
    }

    if (request.method === "GET") {
      const row = await env.DB.prepare(
        "SELECT tier, email, licence_key_hash FROM users WHERE clerk_user_id = ?"
      ).bind(session.userId).first();
      // A refunded/revoked/suspended licence no longer entitles:
      // users.tier is a cache the refund webhook does not clear,
      // so the licences row decides (same rule as tier.js).
      let licenceTier = row ? row.tier : "free";
      let licenceStatus = null;
      if (row && row.licence_key_hash) {
        try {
          const lic = await env.DB.prepare(
            "SELECT tier, status FROM licences WHERE key_hash = ?"
          ).bind(row.licence_key_hash).first();
          if (lic) {
            licenceStatus = lic.status;
            licenceTier = lic.status === "active" ? lic.tier : "free";
          }
        } catch (e) { /* no licences table: cached tier stands */ }
      } else if (row && !row.licence_key_hash) {
        licenceTier = "free"; // users.tier without a key is not a licence
      }
      const sub = await subscriptionState(env, session, licenceTier);
      if (!row) {
        return json({
          linked: false, tier: null, email: session.email,
          effective_tier: sub.effective_tier, subscription: sub.subscription, pass: sub.pass, seat: sub.seat || null,
        });
      }
      const seats = row.licence_key_hash && licenceTier !== "free"
        ? await seatState(env, row.licence_key_hash, licenceTier, null, session.userId)
        : null;
      return json({
        linked: !!row.licence_key_hash,
        tier: licenceTier === "free" ? null : licenceTier,
        email: row.email,
        ...(licenceStatus && licenceStatus !== "active"
          ? { licence_status: licenceStatus } : {}),
        effective_tier: sub.effective_tier, subscription: sub.subscription, pass: sub.pass, seat: sub.seat || null,
        ...(seats ? { seats: { used: seats.used, included: seats.included } } : {}),
      });
    }

    if (request.method === "DELETE") return unlinkLicence(env, session);

    if (request.method === "POST") {
      let body = {};
      try { body = await request.json(); } catch (e) {}
      if (body.action === "unlink") return unlinkLicence(env, session);
      const key = (body.licence_key || "").trim();
      if (!key) return json({ error: "licence_key is required" }, 400);
      const check = await verifyLicenceKey(key, env);
      if (!check.valid) {
        if (check.unconfigured) {
          return json({ error: check.reason + " — see docs/clerk-auth.md" }, 503);
        }
        return json({ error: "Invalid key: " + check.reason }, 400);
      }
      const hash = await keyHash(key);
      // A suspended licence cannot be linked to dodge the
      // suspension by moving it to a fresh account.
      if ((await suspensionForKey(env.DB, hash, session.email)).suspended) {
        return json({ ok: false, error: SUSPENDED_ERROR }, 403);
      }
      // A refunded/revoked licence cannot be (re)linked to regain
      // caps — signature alone is not entitlement once D1 knows
      // the key. No row = minted before the sync; link stands.
      try {
        const lic = await env.DB.prepare(
          "SELECT status FROM licences WHERE key_hash = ?"
        ).bind(hash).first();
        if (lic && lic.status !== "active") {
          return json({ ok: false, licence_status: lic.status,
            error: `this licence is ${lic.status} — it no longer unlocks a plan` }, 403);
        }
      } catch (e) { /* no licences table: signature stands */ }
      // Seats: a NEW account on this key needs a free seat;
      // re-linking an account already counted always works.
      const seats = await seatState(env, hash, check.tier, check.scheme, session.userId);
      if (!seats.mine && seats.used >= seats.included) {
        const tierName = check.tier.charAt(0).toUpperCase() + check.tier.slice(1);
        return json({
          ok: false,
          error: seats.included === 1
            ? `the seat on this ${tierName} licence is already in use by another account — unlink that account first, or contact sales@deletedproof.northforgelabs.dev`
            : `all ${seats.included} seats on this ${tierName} licence are in use — unlink a device/account or contact sales@deletedproof.northforgelabs.dev`,
          seats: { used: seats.used, included: seats.included },
        }, 403);
      }
      const now = Math.floor(Date.now() / 1000);
      await env.DB.prepare(
        `INSERT INTO users (clerk_user_id, email, licence_key_hash, tier, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(clerk_user_id) DO UPDATE SET
           email = excluded.email,
           licence_key_hash = excluded.licence_key_hash,
           tier = excluded.tier,
           updated_at = excluded.updated_at`
      ).bind(session.userId, session.email || "", hash, check.tier, now, now).run();
      return json({
        ok: true, linked: true, tier: check.tier, email: session.email,
        seats: {
          used: seats.mine ? seats.used : seats.used + 1,
          included: seats.included,
        },
      });
    }

    return json({ error: "method not allowed" }, 405);
  } catch (e) {
    if (e && e.status) return json({ error: e.message }, e.status);
    return json({ error: "link-licence failed: " + (e && e.message ? e.message : String(e)) }, 500);
  }
}
