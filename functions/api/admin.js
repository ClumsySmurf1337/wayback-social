// POST /api/admin — account/licence suspension actions (prod gap
// audit §3). The admin surface for functions/_lib/suspension.js.
//
// AUTH: shared secret, NOT Clerk — header `x-admin-secret` must
// equal env ADMIN_SECRET (Pages secret, set by John; never in this
// repo). Compared in constant time (both sides SHA-256 hashed
// first, so length leaks nothing). ADMIN_SECRET unset -> 503
// "not configured": this endpoint is NEVER open by default.
// Wrong/missing secret -> 401, with no hint which part failed.
//
// ACTIONS (JSON body {action, ...}):
//   suspend_user      {email | clerk_user_id, reason?}
//   unsuspend_user    {email | clerk_user_id, reason?}
//   suspend_licence   {key_prefix | email, reason?}
//   unsuspend_licence {key_prefix | email, reason?}
//   status            {email} — read-only lookup: user status +
//                     that email's licences (prefix/tier/status).
//   brand_list        {} — site-brands registry: every brand with
//                     source (d1|static), version, updated_at.
//   brand_update      {brand_key, patch, reason?} — patch brand
//                     fields in D1 (validated; see brand-registry).
//   credit_adjust     {email, delta, idempotency_key, reason?}
//   pass_revoke       {email | clerk_user_id, kind?, reason?}
//   billing_lookup    {email} — subs/licences/passes/credits.
//   suspend_user also pauses Stripe billing (pause_collection
//   void) and unsuspend_user resumes it; result reports
//   billing_paused honestly (docs/admin-ops.md runbook).
//   brand_reset       {brand_key, reason?} — delete the D1 row;
//                     static brands.json copy takes over again.
// No GET, no user listing — the surface stays as small as the job
// allows. Every mutating action writes an admin_audit_log row
// (target = Clerk id / email / key PREFIX; never a raw key, never
// a searched handle, never an IP).
//
// CLERK BAN: suspend_user also bans the user in Clerk (Backend
// API POST /v1/users/{id}/ban) when CLERK_SECRET_KEY is set and a
// real Clerk id is known, so sign-in dies too; unsuspend unbans.
// Best-effort: a Clerk failure is reported (clerk_ban: false) and
// the D1 suspension still applies — enforcement here never
// depends on Clerk being reachable.
//
// MIGRATION: needs migrations/0009_suspension.sql. Before it is
// applied, actions answer an honest 503 naming the migration
// instead of pretending a suspension happened. No DB binding ->
// 503 as well (fail-closed).
import {
  isMissingSchema, suspendUser, unsuspendUser,
  suspendLicence, unsuspendLicence,
} from "../_lib/suspension.js";
import { checkRateLimit } from "../_lib/rate-limit.js";
import {
  listBrands, updateBrand, resetBrand,
} from "../_lib/brand-registry.js";
import { resendCheck } from "../_lib/resend-check.js";
import { createProofSession } from "../_lib/stripe-proof.js";
import { grantAdminStudio, passState, passesForAccount } from "../_lib/passes.js";
import {
  billingLookup, creditAdjust, launchStatus, passRevoke, setBillingPaused,
} from "../_lib/admin-ops.js";

const ACTIONS = [
  "suspend_user", "unsuspend_user",
  "suspend_licence", "unsuspend_licence", "status",
  "brand_list", "brand_update", "brand_reset",
  "resend_check", "stripe_proof_session", "grant_studio",
  "credit_adjust", "pass_revoke", "billing_lookup", "launch_status",
];

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Constant-time secret comparison. Both values are hashed first
 * so the loop always runs over 32 bytes regardless of input
 * length or content. */
async function secretMatches(provided, expected) {
  if (!provided || !expected) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(provided)),
    crypto.subtle.digest("SHA-256", enc.encode(expected)),
  ]);
  const av = new Uint8Array(a);
  const bv = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < av.length; i++) diff |= av[i] ^ bv[i];
  return diff === 0;
}

function cleanEmail(v) {
  if (typeof v !== "string") return null;
  const email = v.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function cleanClerkId(v) {
  if (typeof v !== "string") return null;
  const id = v.trim();
  return /^user_[A-Za-z0-9]+$/.test(id) ? id : null;
}

function cleanKeyPrefix(v) {
  if (typeof v !== "string") return null;
  const prefix = v.trim().toUpperCase();
  // key_prefix is the first 24 chars of a key, e.g.
  // DP2-STUDIO-372HNQ5XFCL23X5T — accept the full prefix or a
  // shorter unique head of it, never a full key (a full DP2 key
  // is far longer and carries a signature after the random part).
  return /^DP[12]-(FREE|STARTER|PRO|STUDIO)-[A-Z0-9]{4,16}$/.test(prefix)
    ? prefix : null;
}

/** Best-effort Clerk ban/unban. Returns true/false, or null when
 * not attempted (no secret key, or no real Clerk id known). */
async function clerkBan(env, clerkUserId, ban) {
  if (!env.CLERK_SECRET_KEY || !clerkUserId) return null;
  try {
    const res = await fetch(
      `https://api.clerk.com/v1/users/${clerkUserId}/${ban ? "ban" : "unban"}`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
      });
    return !!res.ok;
  } catch (e) {
    return false;
  }
}

async function statusLookup(db, email) {
  const user = await db.prepare(
    "SELECT clerk_user_id, tier, status, suspended_at FROM users WHERE email = ?"
  ).bind(email).first();
  const licences = await db.prepare(
    "SELECT key_prefix, tier, status, suspended_at FROM licences WHERE email = ?"
  ).bind(email).all();
  const passes = await passesForAccount(db, { email });
  return {
    ok: true,
    passes: passes.map((r) => passState(r)),
    action: "status",
    email,
    user: user
      ? {
          clerk_user_id: user.clerk_user_id.startsWith("email:")
            ? null : user.clerk_user_id,
          tier: user.tier,
          status: user.status,
          suspended_at: user.suspended_at ?? null,
        }
      : null,
    licences: (licences?.results || []).map((r) => ({
      key_prefix: r.key_prefix,
      tier: r.tier,
      status: r.status,
      suspended_at: r.suspended_at ?? null,
    })),
  };
}

export async function onRequest(context) {
  const { request, env } = context;
  try {
    if (request.method !== "POST") return json({ error: "POST only" }, 405);
    if (!env || !env.ADMIN_SECRET) {
      return json({ ok: false, error: "admin endpoint not configured (ADMIN_SECRET env var)" }, 503);
    }
    // Brute-force brake: count attempts per IP before checking the
    // secret (anonymous bucket, fail-open if D1 is down; the WAF
    // rule is the outer layer).
    const limited = await checkRateLimit(env, request,
      { tier: "free", source: "anonymous" }, undefined, "admin");
    if (limited) return json({ ok: false, error: limited.body.error }, 429);
    const provided = request.headers.get("x-admin-secret") || "";
    if (!(await secretMatches(provided, env.ADMIN_SECRET))) {
      return json({ ok: false, error: "unauthorized" }, 401);
    }
    if (!env.DB) {
      return json({ ok: false, error: "D1 database not configured yet (DB binding)" }, 503);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ ok: false, error: "invalid JSON" }, 400);
    }
    const action = body && body.action;
    if (!ACTIONS.includes(action)) {
      return json({ ok: false, error: `action must be one of: ${ACTIONS.join(", ")}` }, 400);
    }
    const email = cleanEmail(body.email);
    const clerkUserId = cleanClerkId(body.clerk_user_id);
    const keyPrefix = cleanKeyPrefix(body.key_prefix);
    const reason = typeof body.reason === "string" ? body.reason : null;
    if (body.email !== undefined && !email) {
      return json({ ok: false, error: "email is not a valid email address" }, 400);
    }
    if (body.clerk_user_id !== undefined && !clerkUserId) {
      return json({ ok: false, error: "clerk_user_id must look like user_..." }, 400);
    }
    if (body.key_prefix !== undefined && !keyPrefix) {
      return json({ ok: false, error: "key_prefix must look like DP2-<TIER>-<prefix> (never send a full key)" }, 400);
    }

    if (action === "brand_list" || action === "brand_update" || action === "brand_reset") {
      try {
        if (action === "brand_list") {
          return json({ ok: true, action, brands: await listBrands(env.DB) });
        }
        const result = action === "brand_update"
          ? await updateBrand(env.DB, body.brand_key, body.patch)
          : await resetBrand(env.DB, body.brand_key);
        // Audit best-effort: a missing audit table (0009 not applied)
        // must not fail a brand edit that already landed.
        try {
          await env.DB.prepare(
            `INSERT INTO admin_audit_log (action, target_type, target_id, reason, created_at)
             VALUES (?, 'brand', ?, ?, ?)`,
          ).bind(action, body.brand_key, reason, Math.floor(Date.now() / 1000)).run();
        } catch { /* audit is best-effort here */ }
        return json({ ok: true, action, brand_key: body.brand_key, ...result });
      } catch (e) {
        const msg = e?.message || String(e);
        if (/no such table/i.test(msg)) {
          return json({
            ok: false,
            error: "brand registry schema missing — apply migrations/0013_site_brands.sql",
          }, 503);
        }
        return json({ ok: false, error: msg }, 400);
      }
    }
    if (action === "resend_check") {
      // Domain status + optional verify trigger + optional test
      // send to the fixed admin recipient (see resend-check.js).
      const result = await resendCheck(env, {
        verify: body.verify === true,
        testEmail: body.test_email === true,
      });
      return json({ action, ...result }, result.ok ? 200 : 503);
    }
    if (action === "stripe_proof_session") {
      if (!email) return json({ ok: false, error: "stripe_proof_session needs an email" }, 400);
      const result = await createProofSession(env, {
        email, clerkUserId,
        priceId: typeof body.price_id === "string" ? body.price_id : null,
        productId: typeof body.product_id === "string" ? body.product_id : null,
      });
      return json({ action, ...result });
    }
    if (action === "grant_studio") {
      if (!email && !clerkUserId) return json({ ok: false, error: "grant_studio needs an email or clerk_user_id" }, 400);
      let cid = clerkUserId;
      if (!cid && email) {
        const u = await env.DB.prepare("SELECT clerk_user_id FROM users WHERE lower(email)=?").bind(email).first();
        if (u && String(u.clerk_user_id).startsWith("user_")) cid = u.clerk_user_id;
      }
      const result = await grantAdminStudio(env.DB, { clerkUserId: cid, email });
      try { await env.DB.prepare(`INSERT INTO admin_audit_log (action, target_type, target_id, reason, created_at) VALUES ('grant_studio','user',?,?,?)`).bind(cid || email, reason || "admin free Studio", Math.floor(Date.now()/1000)).run(); } catch {}
      return json({ ok: true, action, duplicate: result.duplicate, clerk_user_id: cid, email, pass: passState(result.pass) });
    }
    if (action === "credit_adjust") {
      if (!email) return json({ ok: false, error: "credit_adjust needs an email" }, 400);
      const result = await creditAdjust(env.DB, {
        email, delta: body.delta,
        idempotencyKey: body.idempotency_key, reason });
      return json(result, result.ok ? 200 : result.status || 400);
    }
    if (action === "pass_revoke") {
      if (!email && !clerkUserId) {
        return json({ ok: false, error: "pass_revoke needs an email or clerk_user_id" }, 400);
      }
      const kind = typeof body.kind === "string" ? body.kind : null;
      return json(await passRevoke(env.DB, { email, clerkUserId, kind, reason }));
    }
    if (action === "billing_lookup") {
      if (!email) return json({ ok: false, error: "billing_lookup needs an email" }, 400);
      return json(await billingLookup(env.DB, { email }));
    }
    if (action === "launch_status") {
      return json(await launchStatus(env.DB, {}));
    }
    if (action === "status") {
      if (!email) return json({ ok: false, error: "status needs an email" }, 400);
      return json(await statusLookup(env.DB, email));
    }
    if (action === "suspend_user" || action === "unsuspend_user") {
      if (!email && !clerkUserId) {
        return json({ ok: false, error: `${action} needs an email or clerk_user_id` }, 400);
      }
      const fn = action === "suspend_user" ? suspendUser : unsuspendUser;
      const result = await fn(env.DB, { clerkUserId, email, reason });
      const banResult = await clerkBan(
        env, result.clerkUserId, action === "suspend_user");
      // #122: suspension must not keep billing the subscriber.
      const billing = await setBillingPaused(env,
        { email, clerkUserId: result.clerkUserId || clerkUserId },
        action === "suspend_user");
      return json({
        ok: true, action, updated: result.updated,
        clerk_user_id: result.clerkUserId, ...billing,
        ...(action === "suspend_user"
          ? { clerk_ban: banResult } : { clerk_unban: banResult }),
      });
    }
    // suspend_licence / unsuspend_licence
    if (!keyPrefix && !email) {
      return json({ ok: false, error: `${action} needs a key_prefix or email` }, 400);
    }
    const fn = action === "suspend_licence" ? suspendLicence : unsuspendLicence;
    const result = await fn(env.DB, { keyPrefix, email, reason });
    return json({ ok: true, action, updated: result.updated });
  } catch (e) {
    if (isMissingSchema(e)) {
      return json({
        ok: false,
        error: "suspension schema missing — apply migrations/0009_suspension.sql",
      }, 503);
    }
    return json({ ok: false, error: "admin failed: " + (e?.message || String(e)) }, 500);
  }
}
