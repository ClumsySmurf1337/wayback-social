// Admin billing ops (#122) for functions/api/admin.js — the
// actions that were missing: credit adjust, pass revoke, billing
// lookup, and pausing/resuming Stripe billing on suspend/
// unsuspend (a suspended subscriber must not keep being billed).
// Every action is audit-logged by the caller. No route here —
// files under functions/_lib/ are ignored by the Pages router.
import { creditBalance, findClerkUserIdByEmail, insertCredit } from "./credits.js";
import { passState, passesForAccount } from "./passes.js";

async function audit(db, action, targetId, reason) {
  try {
    await db.prepare(
      `INSERT INTO admin_audit_log (action, target_type, target_id, reason, created_at)
       VALUES (?, 'user', ?, ?, ?)`,
    ).bind(action, targetId, reason || null, Math.floor(Date.now() / 1000)).run();
  } catch { /* audit table may predate 0009; action already landed */ }
}

/** credit_adjust {email, delta, idempotency_key, reason} — one
 * ledger row, idempotent on the caller-supplied key so a retried
 * admin call never double-grants. Delta bounded to stop typos. */
export async function creditAdjust(db, { email, delta, idempotencyKey, reason }) {
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100000) {
    return { ok: false, status: 400, error: "delta must be a nonzero integer within ±100000" };
  }
  if (!idempotencyKey || typeof idempotencyKey !== "string") {
    return { ok: false, status: 400, error: "idempotency_key is required (one per adjustment)" };
  }
  const clerkUserId = await findClerkUserIdByEmail(db, email);
  const res = await insertCredit(db, {
    clerkUserId, email, delta, kind: "admin_adjust",
    ref: "admin:" + idempotencyKey,
    note: "admin credit adjust" + (reason ? ": " + reason : ""),
  });
  const balance = await creditBalance(db, clerkUserId, email);
  await audit(db, "credit_adjust", email, `delta=${delta} ${reason || ""}`.trim());
  return { ok: true, action: "credit_adjust", email, delta,
    duplicate: res.duplicate, balance };
}

/** pass_revoke {email|clerk_user_id, kind?} — revoke active
 * passes (all kinds, or one kind). Revoked intro passes still
 * count as used (passes.js), so this cannot reset a trial. */
export async function passRevoke(db, { email, clerkUserId, kind, reason }) {
  let sql = `UPDATE passes SET status = 'revoked'
             WHERE status = 'active' AND (clerk_user_id = ? OR lower(email) = lower(?))`;
  const binds = [clerkUserId || null, email || null];
  if (kind) { sql += " AND kind = ?"; binds.push(kind); }
  let res;
  try {
    res = await db.prepare(sql).bind(...binds).run();
  } catch (e) {
    if (/no such table/i.test(e?.message || "")) {
      return { ok: true, action: "pass_revoke", revoked: 0, note: "passes table not applied" };
    }
    throw e;
  }
  const revoked = res?.meta?.changes ?? 0;
  await audit(db, "pass_revoke", clerkUserId || email,
    `kind=${kind || "all"} revoked=${revoked} ${reason || ""}`.trim());
  return { ok: true, action: "pass_revoke", revoked, kind: kind || "all" };
}

/** billing_lookup {email} — subscriptions, licences, passes and
 * credit balance for support/refund work. Read-only; Stripe ids
 * are shown (admin-only surface) so a refund can be found in the
 * Stripe dashboard. No card data exists here to show. */
export async function billingLookup(db, { email }) {
  const clerkUserId = await findClerkUserIdByEmail(db, email);
  let subscriptions = [];
  try {
    const rows = await db.prepare(
      `SELECT tier, status, billing_period, current_period_end,
              cancel_at_period_end, stripe_subscription_id,
              stripe_customer_id, grace_until
       FROM subscriptions
       WHERE lower(email) = lower(?) OR clerk_user_id = ?
       ORDER BY updated_at DESC LIMIT 20`,
    ).bind(email, clerkUserId || null).all();
    subscriptions = rows?.results || [];
  } catch (e) {
    if (!/no such table/i.test(e?.message || "")) throw e;
  }
  const licences = await db.prepare(
    "SELECT key_prefix, tier, status, reports_used FROM licences WHERE lower(email) = lower(?)",
  ).bind(email).all();
  const passes = await passesForAccount(db, { email, clerkUserId });
  let balance = null;
  try { balance = await creditBalance(db, clerkUserId, email); }
  catch (e) { if (!/no such table/i.test(e?.message || "")) throw e; }
  return { ok: true, action: "billing_lookup", email,
    clerk_user_id: clerkUserId, subscriptions,
    licences: licences?.results || [],
    passes: passes.map((r) => passState(r)),
    credit_balance: balance };
}

/** Pause (suspend) or resume (unsuspend) Stripe billing for the
 * account's live subscriptions. Pause uses pause_collection
 * behavior=void: no invoices are charged while suspended.
 * Best-effort with honest reporting — no STRIPE_SECRET_KEY or a
 * Stripe failure returns billing_paused:false + note, and the
 * D1 suspension still applies (runbook: docs/admin-ops.md). */
export async function setBillingPaused(env, { email, clerkUserId }, paused, fetchFn) {
  const doFetch = fetchFn || fetch;
  let rows = [];
  try {
    const res = await env.DB.prepare(
      `SELECT stripe_subscription_id FROM subscriptions
       WHERE (lower(email) = lower(?) OR clerk_user_id = ?)
         AND status IN ('active', 'past_due', 'trialing')
         AND stripe_subscription_id IS NOT NULL`,
    ).bind(email || null, clerkUserId || null).all();
    rows = res?.results || [];
  } catch (e) {
    if (/no such table/i.test(e?.message || "")) {
      return { billing_paused: paused ? false : null, subscriptions: 0,
        note: "subscriptions table not applied — nothing to pause" };
    }
    throw e;
  }
  if (!rows.length) {
    return { billing_paused: paused, subscriptions: 0,
      note: "no live subscription — nothing billed" };
  }
  const secret = env.STRIPE_SECRET_KEY || "";
  if (!secret) {
    return { billing_paused: false, subscriptions: rows.length,
      note: "STRIPE_SECRET_KEY not configured — pause billing manually in Stripe (docs/admin-ops.md)" };
  }
  let done = 0;
  const failures = [];
  for (const row of rows) {
    try {
      const body = paused
        ? "pause_collection[behavior]=void"
        : "pause_collection=";
      const res = await doFetch(
        `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(row.stripe_subscription_id)}`,
        { method: "POST",
          headers: { Authorization: `Bearer ${secret}`,
            "Content-Type": "application/x-www-form-urlencoded" },
          body });
      if (res.ok) done += 1;
      else failures.push(row.stripe_subscription_id + ": HTTP " + res.status);
    } catch (e) {
      failures.push(row.stripe_subscription_id + ": " + (e?.message || e));
    }
  }
  return { billing_paused: paused ? done === rows.length : done === 0 ? false : null,
    billing_resumed: paused ? undefined : done === rows.length,
    subscriptions: rows.length, updated: done,
    ...(failures.length ? { note: "Stripe failures: " + failures.join("; ") } : {}) };
}

/** launch_status (#120) — buyer count toward the launch-pricing
 * end condition (pricing.yaml launch.buyers, 500). Buyers =
 * distinct emails with a licence or a subscription. Read-only;
 * when buyers >= limit or started_on + days passes, follow the
 * runbook in docs/admin-ops.md (regular-price checkout links). */
export async function launchStatus(db, { buyersLimit = 500 } = {}) {
  const emails = new Set();
  let unknown = false;
  for (const table of ["licences", "subscriptions"]) {
    try {
      const res = await db.prepare(
        `SELECT DISTINCT lower(email) AS e FROM ${table}
         WHERE email IS NOT NULL AND email <> ''`).bind().all();
      for (const r of (res && res.results) || []) if (r.e) emails.add(r.e);
    } catch (e) {
      if (!/no such table/i.test(e?.message || "")) throw e;
      unknown = true; // one source missing: count is a floor, not exact
    }
  }
  const buyers = emails.size;
  return { ok: true, action: "launch_status", buyers,
    buyers_limit: buyersLimit, launch_ended_by_buyers: buyers >= buyersLimit,
    ...(unknown ? { buyers_is_floor: true } : {}) };
}
