// Trial / sample pass entitlement + persistence (issue #34) — the
// one place that knows what a pass row entitles an account to, so
// the trial endpoint, the Stripe webhook, the dashboard read
// (link-licence) and the proxies (tier.js) never drift apart. No
// route here — files under functions/_lib/ are ignored by the
// Pages Functions router.
//
// MODEL (John's spec, 2026-11-27; docs/issues-draft-34-trial.md):
//   trial    free, 7 days Starter caps, 0 evidence reports,
//            once per account ever, no card, lapses to free.
//   sample   $0.50, 24h Starter + 1 evidence report, once ever.
//   taster   $1, 7 days Starter + 1 report, once ever.
//   week_pro $5, 7 days Pro + 1 report, repeatable rental.
// A pass mints NO licence key — the D1 row is the entitlement and
// expiry is checked server-side from expires_at on every read
// (a signed key payload carries no expiry). Effective tier =
// max(licence, subscription, active pass); see tier.js.
//
// Ownership mirrors subscriptions (0006): clerk_user_id when known,
// else email-keyed until claimed on sign-in. Once-per-account is
// checked against BOTH clerk id and email, and backstopped by the
// partial unique indexes in migration 0007. A revoked (refunded)
// intro pass still counts as used — the offer does not reset.
//
// Migration 0007 may not be applied yet: reads degrade to "no
// pass" and writes throw PassesTableMissing, which callers turn
// into an honest 503 (trial endpoint) or 500-so-Stripe-retries
// (webhook grant). Revocation reads/writes tolerate the missing
// table as "nothing to revoke" — a pass could not have been
// granted before the table existed.
export const PASS_DEFS = {
  trial:    { tier: "starter", durationSeconds: 7 * 86400, reports: 0, oncePerAccount: true,  priceCents: 0 },
  sample:   { tier: "starter", durationSeconds: 86400,     reports: 1, oncePerAccount: true,  priceCents: 50 },
  taster:   { tier: "starter", durationSeconds: 7 * 86400, reports: 1, oncePerAccount: true,  priceCents: 100 },
  week_pro: { tier: "pro",     durationSeconds: 7 * 86400, reports: 1, oncePerAccount: false, priceCents: 500 },
  // Admin grant (John 2026-12-14): free full Studio, no Stripe.
  admin_grant: { tier: "studio", durationSeconds: 100 * 365 * 86400, reports: 10000, oncePerAccount: true, priceCents: 0 },
};
// Kinds a Stripe checkout can grant (the trial is free/account-only).
export const PAID_PASS_KINDS = ["sample", "taster", "week_pro"];

const TIER_RANK = { free: 0, starter: 1, pro: 2, studio: 3 };
const COLUMNS = `id, clerk_user_id, email, kind, tier, starts_at,
  expires_at, reports_included, reports_used, stripe_session_id,
  stripe_payment_intent, status, created_at`;

export function normalizePassKind(kind) {
  const k = String(kind || "").toLowerCase();
  return PASS_DEFS[k] ? k : null;
}

function isNoSuchTable(err) {
  return /no such table/i.test(err?.message || "");
}
function isUniqueViolation(err) {
  return /unique constraint/i.test(err?.message || "");
}
function cleanEmail(email) {
  const e = typeof email === "string" ? email.trim().toLowerCase() : "";
  return e.includes("@") ? e : null;
}
function nowSeconds(now) {
  return now || Math.floor(Date.now() / 1000);
}

export class PassesTableMissing extends Error {
  constructor() {
    super("passes table missing — apply migrations/0007_trial_passes.sql");
    this.code = "passes_table_missing";
  }
}

/** Pure entitlement: the tier this row grants at `nowSec`, or
 * null. Status must be active AND now inside [starts_at,
 * expires_at) — expiry is always re-checked, so a stale 'active'
 * row past expires_at grants nothing. */
export function passEntitlement(row, nowSec) {
  if (!row || !TIER_RANK[row.tier]) return null;
  if (row.status !== "active") return null;
  const now = nowSeconds(nowSec);
  if (now < (row.starts_at || 0) || now >= (row.expires_at || 0)) return null;
  return row.tier;
}

/** Public pass state for API responses (dashboard / trial page).
 * status is the EFFECTIVE status: an active row past expiry reads
 * 'expired' even though nothing sweeps the stored value. */
export function passState(row, nowSec) {
  if (!row) return null;
  const now = nowSeconds(nowSec);
  const entitled = passEntitlement(row, now) != null;
  const included = row.reports_included || 0;
  const used = row.reports_used || 0;
  return {
    kind: row.kind,
    tier: row.tier,
    starts_at: row.starts_at,
    expires_at: row.expires_at,
    reports_included: included,
    reports_used: used,
    reports_remaining: Math.max(0, included - used),
    status: row.status === "revoked" ? "revoked" : entitled ? "active" : "expired",
  };
}

/** Every pass row owned by this account (clerk id OR email — the
 * email arm catches guest purchases and second accounts reusing
 * the same email). Missing table reads as no passes. */
export async function passesForAccount(db, { clerkUserId, email } = {}) {
  if (!db || (!clerkUserId && !cleanEmail(email))) return [];
  try {
    const res = await db.prepare(
      `SELECT ${COLUMNS} FROM passes
       WHERE clerk_user_id = ? OR (email IS NOT NULL AND lower(email) = ?)`
    ).bind(clerkUserId || null, cleanEmail(email) || "").all();
    return (res && res.results) || [];
  } catch (e) {
    if (isNoSuchTable(e)) return [];
    throw e;
  }
}

/** The account's best live pass (highest tier, then latest
 * expiry), or null. Missing table = no pass, never an error. */
export async function activePass(db, { clerkUserId, email } = {}, nowSec) {
  const rows = await passesForAccount(db, { clerkUserId, email });
  let best = null;
  for (const row of rows) {
    const tier = passEntitlement(row, nowSec);
    if (!tier) continue;
    if (!best || TIER_RANK[tier] > TIER_RANK[best.tier]
        || (TIER_RANK[tier] === TIER_RANK[best.tier]
            && row.expires_at > best.expires_at)) {
      best = row;
    }
  }
  return best;
}

/** Has this account already had a once-per-account kind (any
 * status — a refunded intro pass still counts as used)? Returns
 * the prior row or null. */
export async function priorOncePass(db, kind, { clerkUserId, email } = {}) {
  const rows = await passesForAccount(db, { clerkUserId, email });
  return rows.find((r) => r.kind === kind) || null;
}

async function insertPass(db, fields, nowSec) {
  const now = nowSeconds(nowSec);
  const def = PASS_DEFS[fields.kind];
  try {
    const res = await db.prepare(
      `INSERT INTO passes (clerk_user_id, email, kind, tier, starts_at,
         expires_at, reports_included, reports_used, stripe_session_id,
         stripe_payment_intent, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'active', ?)`
    ).bind(
      fields.clerkUserId || null, cleanEmail(fields.email), fields.kind,
      def.tier, now, now + def.durationSeconds, def.reports,
      fields.sessionId || null, fields.paymentIntent || null, now,
    ).run();
    return {
      id: res?.meta?.last_row_id ?? null,
      clerk_user_id: fields.clerkUserId || null,
      email: cleanEmail(fields.email),
      kind: fields.kind, tier: def.tier,
      starts_at: now, expires_at: now + def.durationSeconds,
      reports_included: def.reports, reports_used: 0,
      stripe_session_id: fields.sessionId || null,
      stripe_payment_intent: fields.paymentIntent || null,
      status: "active", created_at: now,
    };
  } catch (e) {
    if (isNoSuchTable(e)) throw new PassesTableMissing();
    throw e;
  }
}

/** Start the free 7-day trial. One per account ever (clerk id and
 * email both checked). Returns {ok:true, pass} or
 * {ok:false, reason:"already_used", pass:<prior row>}. Throws
 * PassesTableMissing when migration 0007 is not applied. */
export async function startTrial(db, { clerkUserId, email } = {}, nowSec) {
  if (!clerkUserId) throw new Error("startTrial needs a clerkUserId");
  const prior = await priorOncePass(db, "trial", { clerkUserId, email });
  if (prior) return { ok: false, reason: "already_used", pass: prior };
  try {
    const pass = await insertPass(db, { kind: "trial", clerkUserId, email }, nowSec);
    return { ok: true, pass };
  } catch (e) {
    if (isUniqueViolation(e)) {
      // Lost a race with a concurrent request — the index held.
      const row = await priorOncePass(db, "trial", { clerkUserId, email });
      return { ok: false, reason: "already_used", pass: row };
    }
    throw e;
  }
}

/** Grant a paid pass from a completed Stripe checkout. Idempotent
 * on the session id (redelivery returns the same row). A second
 * once-per-account purchase is REFUSED ({granted:false,
 * reason:"once_per_account"}) — the buyer was charged, so the
 * webhook surfaces it for a manual refund; the pass is never
 * silently doubled. Throws PassesTableMissing (webhook 500s so
 * Stripe retries once migration 0007 lands). */
export async function grantPass(db, { kind, clerkUserId, email, sessionId, paymentIntent } = {}, nowSec) {
  const k = normalizePassKind(kind);
  // PAID kinds only: trial is account-started and admin_grant
  // is admin-granted — a checkout metadata.kind naming either
  // must never mint it (admin_grant is 100y Studio).
  if (!k || !PAID_PASS_KINDS.includes(k)) {
    throw new Error(`grantPass: not a paid pass kind: ${kind}`);
  }
  if (!clerkUserId && !cleanEmail(email)) {
    throw new Error("grantPass: no account email or clerk id — pass would be unclaimable");
  }
  if (sessionId) {
    let existing = null;
    try {
      existing = await db.prepare(
        `SELECT ${COLUMNS} FROM passes WHERE stripe_session_id = ?`
      ).bind(sessionId).first();
    } catch (e) {
      if (isNoSuchTable(e)) throw new PassesTableMissing();
      throw e;
    }
    if (existing) return { granted: true, duplicate: true, pass: existing };
  }
  if (PASS_DEFS[k].oncePerAccount) {
    const prior = await priorOncePass(db, k, { clerkUserId, email });
    if (prior) return { granted: false, reason: "once_per_account", pass: prior };
  }
  try {
    const pass = await insertPass(db,
      { kind: k, clerkUserId, email, sessionId, paymentIntent }, nowSec);
    return { granted: true, duplicate: false, pass };
  } catch (e) {
    if (isUniqueViolation(e)) {
      // Race: either this session landed twice or a concurrent
      // purchase claimed the once-per-account slot first.
      if (sessionId) {
        const existing = await db.prepare(
          `SELECT ${COLUMNS} FROM passes WHERE stripe_session_id = ?`
        ).bind(sessionId).first();
        if (existing) return { granted: true, duplicate: true, pass: existing };
      }
      const prior = await priorOncePass(db, k, { clerkUserId, email });
      return { granted: false, reason: "once_per_account", pass: prior };
    }
    throw e;
  }
}

async function revokeWhere(db, column, value) {
  if (!db || !value) return { revoked: 0 };
  try {
    const res = await db.prepare(
      `UPDATE passes SET status = 'revoked'
       WHERE ${column} = ? AND status = 'active'`
    ).bind(value).run();
    return { revoked: res?.meta?.changes || 0 };
  } catch (e) {
    if (isNoSuchTable(e)) return { revoked: 0, tableMissing: true };
    throw e;
  }
}

/** Refund / chargeback: end the pass bought with this payment
 * intent immediately. Missing table = nothing was ever granted. */
export function revokePassByPaymentIntent(db, paymentIntent) {
  return revokeWhere(db, "stripe_payment_intent", paymentIntent);
}

/** Async payment failure: end the pass from this checkout session. */
export function revokePassBySession(db, sessionId) {
  return revokeWhere(db, "stripe_session_id", sessionId);
}

/** Claim guest passes onto the signed-in account (email match,
 * clerk id still NULL) — same pattern as subscriptions/credits.
 * Best-effort: missing table is a no-op. */
export async function claimPasses(db, { clerkUserId, email } = {}) {
  if (!db || !clerkUserId || !cleanEmail(email)) return 0;
  try {
    const res = await db.prepare(
      `UPDATE passes SET clerk_user_id = ?
       WHERE clerk_user_id IS NULL AND lower(email) = ?`
    ).bind(clerkUserId, cleanEmail(email)).run();
    return res?.meta?.changes || 0;
  } catch (e) {
    if (isNoSuchTable(e)) return 0;
    throw e;
  }
}

/** Admin free Studio grant. Idempotent: existing live grant returned. */
export async function grantAdminStudio(db, { clerkUserId, email } = {}, nowSec) {
  const prior = await priorOncePass(db, "admin_grant", { clerkUserId, email });
  if (prior && passEntitlement(prior, nowSec)) return { granted: true, duplicate: true, pass: prior };
  if (prior) { // revive expired/revoked grant row
    const now = nowSeconds(nowSec);
    await db.prepare("UPDATE passes SET status='active', starts_at=?, expires_at=?, tier='studio', reports_included=10000, reports_used=0 WHERE id=?")
      .bind(now, now + PASS_DEFS.admin_grant.durationSeconds, prior.id).run();
    return { granted: true, duplicate: false, pass: { ...prior, status: "active", tier: "studio", starts_at: now, expires_at: now + PASS_DEFS.admin_grant.durationSeconds, reports_included: 10000, reports_used: 0 } };
  }
  const pass = await insertPass(db, { kind: "admin_grant", clerkUserId, email }, nowSec);
  return { granted: true, duplicate: false, pass };
}
