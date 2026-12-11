// GET /api/credits/balance — the account's text-fetch credit balance.
//
// Two callers, one endpoint (the balance is the same number):
//   - Dashboard (signed in): Authorization: Bearer <Clerk session
//     token>. Verifies the session, CLAIMS any guest top-up rows
//     for the account's email (see functions/_lib/credits.js), then
//     returns the D1 balance. If the Clerk public_metadata mirror
//     disagrees with D1, D1 wins and the mirror is repaired
//     (best-effort — a failed repair is reported, never fatal).
//   - CLI (?key=<licence key>): verifies the key, resolves the
//     buyer's email + tier from the D1 licences row, and returns
//     the balance for that account (linked or email-claimed). The
//     CLI needs this before a --fetch-credits run to know how far
//     past the included cap it may fetch.
//   - No auth at all: 401. No D1 binding: 503 (fail-closed — a
//     balance must never be invented). Key valid but no D1 row:
//     404 (same honesty as /api/evidence-usage).
//   - Credits never expire. The response always says so.
//
// Response: {balance, email, tier, clerk_user_id, linked,
//   metadata_balance, metadata_in_sync, source: "server"}.
// PRIVACY: only the balance and the account's own email/tier.
// No searched handles, no results.
import { keyHash } from "../../_lib/dp2.js";
import { verifyLicenceKey } from "../../_lib/verify-key.js";
import { verifyClerkSession, bearerToken } from "../../_lib/clerk-session.js";
import {
  creditBalance, claimPendingCredits,
  readCreditsMetadata, syncCreditsMetadata,
} from "../../_lib/credits.js";
import {
  SUSPENDED_ERROR, isUserSuspended, suspensionForKey,
} from "../../_lib/suspension.js";
import { checkRateLimit } from "../../_lib/rate-limit.js";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function licenceRow(db, key) {
  const hash = await keyHash(key);
  const row = await db.prepare(
    "SELECT tier, status, email FROM licences WHERE key_hash = ?"
  ).bind(hash).first();
  return { row, hash };
}

async function clerkUserIdForKey(db, hash) {
  try {
    const u = await db.prepare(
      "SELECT clerk_user_id FROM users WHERE licence_key_hash = ?"
    ).bind(hash).first();
    return (u && u.clerk_user_id) || null;
  } catch (e) {
    if (/no such table/i.test(e?.message || "")) return null;
    throw e;
  }
}

async function handleGet(request, env) {
  if (!env.DB) {
    return json({ error: "D1 database not configured yet (DB binding) — see docs/credits-ledger.md" }, 503);
  }
  const url = new URL(request.url);
  const key = (url.searchParams.get("key") || "").trim();
  const token = bearerToken(request);

  if (key) {
    // CLI path: key-based read. DP1 demo keys verify but have no
    // D1 row by default — same 404 honesty as evidence-usage.
    const check = await verifyLicenceKey(key, env);
    if (!check.valid) {
      if (check.unconfigured) return json({ error: check.reason + " — see docs/clerk-auth.md" }, 503);
      return json({ error: "Invalid key: " + check.reason }, 400);
    }
    const { row, hash } = await licenceRow(env.DB, key);
    if (!row) {
      return json({ error: "no server record for this key — the key has no D1 licences row (dev keys need one; see docs/credits-ledger.md)" }, 404);
    }
    // Suspension (migration 0009): no balance read for a
    // suspended licence/account (spend refuses too).
    if (row.status === "suspended" ||
        (await suspensionForKey(env.DB, hash, row.email)).suspended) {
      return json({ ok: false, error: SUSPENDED_ERROR }, 403);
    }
    const clerkUserId = await clerkUserIdForKey(env.DB, hash);
    const balance = await creditBalance(env.DB, clerkUserId, row.email);
    return json({
      balance, email: row.email, tier: row.tier, clerk_user_id: clerkUserId,
      linked: !!clerkUserId, metadata_balance: null, metadata_in_sync: null,
      source: "server", expires: "never",
    });
  }

  if (token) {
    // Dashboard path: session-token read + claim + mirror repair.
    let session;
    try {
      session = await verifyClerkSession(env, token);
    } catch (e) {
      if (e && e.status) return json({ error: e.message }, e.status);
      return json({ error: "credits-balance failed: " + (e?.message || e) }, 500);
    }
    // Suspension (migration 0009): refused before any claim, so
    // a suspended account cannot pull guest credits in either.
    if (await isUserSuspended(env.DB, {
      clerkUserId: session.userId, email: session.email,
    })) {
      return json({ ok: false, error: SUSPENDED_ERROR }, 403);
    }
    const claimed = await claimPendingCredits(env.DB, session.userId, session.email);
    const balance = await creditBalance(env.DB, session.userId, session.email);
    const metadataBalance = await readCreditsMetadata(env, session.userId);
    let metadataInSync = metadataBalance === balance;
    let repair = null;
    if (!metadataInSync) {
      repair = await syncCreditsMetadata(env, session.userId, balance);
      if (repair.ok) metadataInSync = true;
    }
    return json({
      balance, email: session.email, tier: null, clerk_user_id: session.userId,
      linked: true, claimed_rows: claimed,
      metadata_balance: metadataBalance, metadata_in_sync: metadataInSync,
      ...(repair && !repair.ok ? { metadata_repair_error: repair.reason } : {}),
      source: "server", expires: "never",
    });
  }

  return json({ error: "sign in first (Bearer session token) or pass ?key=<licence key>" }, 401);
}

export async function onRequest(context) {
  const { request, env } = context;
  const limited = await checkRateLimit(env, request,
    { tier: "free", source: "anonymous" }, undefined, "auth");
  if (limited) return json({ error: limited.body.error }, 429);
  try {
    if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
    return await handleGet(request, env);
  } catch (e) {
    if (e && e.status) return json({ error: e.message }, e.status);
    return json({ error: "credits-balance failed: " + (e && e.message ? e.message : String(e)) }, 500);
  }
}
