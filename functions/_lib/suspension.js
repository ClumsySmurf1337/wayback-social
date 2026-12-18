// Account/licence suspension — the one place that knows what
// "suspended" means, so licence-check, link-licence, evidence-
// usage, packs-upload and the credits endpoints never drift apart
// (prod gap audit §3; schema: migrations/0009_suspension.sql).
//
// Suspension is REVERSIBLE and distinct from revocation: refunds
// revoke a licence forever (webhook-driven, status revoked/
// refunded); an admin suspends an abusive account or licence via
// functions/api/admin.js and can unsuspend it. Unsuspend only ever
// moves suspended -> active; it never resurrects a revoked or
// refunded licence, and suspend never overwrites one either.
//
// MIGRATION TOLERANCE: the read helpers (isLicenceSuspended,
// isUserSuspended, suspensionForKey) NEVER throw on a missing
// table/column — before migration 0009 is applied they answer
// "not suspended", so deploying this code ahead of the migration
// cannot break the endpoints (same pattern as credits.js
// isNoSuchTable). The write helpers (suspend*/unsuspend*) DO let
// schema errors propagate: the admin endpoint turns them into an
// honest 503 "apply migration 0009" instead of pretending a
// suspension happened.
//
// PRIVACY: audit rows store action + target (Clerk user id, email,
// or licence key PREFIX) + reason. Never a raw licence key, never
// a searched handle, never an IP.
//
// NOTE: files under functions/_lib/ are ignored by the Pages
// Functions router (underscore prefix) — this is not a route.

export const SUSPENDED_ERROR =
  "account suspended — contact sales@deletedproof.northforgelabs.dev";

export function isMissingSchema(err) {
  return /no such (table|column)/i.test(err?.message || "");
}

function cleanReason(reason) {
  if (typeof reason !== "string") return null;
  const clean = reason.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 500);
  return clean || null;
}

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

/** True when the licence row for this key hash is suspended.
 * Missing row / missing schema -> false (signature validity and
 * revocation are the caller's existing checks, unchanged). */
export async function isLicenceSuspended(db, keyHash) {
  if (!db || !keyHash) return false;
  try {
    const row = await db.prepare(
      "SELECT status FROM licences WHERE key_hash = ?"
    ).bind(keyHash).first();
    return !!row && row.status === "suspended";
  } catch (e) {
    if (isMissingSchema(e)) return false;
    throw e;
  }
}

/** True when the account is suspended. Checks every identifier
 * given: Clerk user id, email (catches pre-emptive 'email:'
 * tombstone rows), and the user row linked to a licence key hash.
 * Any suspended match wins. Missing schema -> false. */
export async function isUserSuspended(db, { clerkUserId, email, licenceKeyHash } = {}) {
  if (!db) return false;
  const checks = [];
  if (clerkUserId) {
    checks.push(["SELECT status FROM users WHERE clerk_user_id = ?", clerkUserId]);
  }
  if (email) {
    checks.push(["SELECT status FROM users WHERE lower(email) = lower(?) AND status = 'suspended'", email]);
  }
  if (licenceKeyHash) {
    checks.push(["SELECT status FROM users WHERE licence_key_hash = ?", licenceKeyHash]);
  }
  for (const [sql, value] of checks) {
    try {
      const row = await db.prepare(sql).bind(value).first();
      if (row && row.status === "suspended") return true;
    } catch (e) {
      if (isMissingSchema(e)) return false;
      throw e;
    }
  }
  return false;
}

/** Combined check for key-authenticated endpoints: the licence
 * itself suspended, or the account behind it (linked user row or
 * the licence's buyer email) suspended. Returns
 * { suspended, scope: "licence" | "user" | null }. */
export async function suspensionForKey(db, keyHash, email) {
  if (await isLicenceSuspended(db, keyHash)) {
    return { suspended: true, scope: "licence" };
  }
  if (await isUserSuspended(db, { email, licenceKeyHash: keyHash })) {
    return { suspended: true, scope: "user" };
  }
  return { suspended: false, scope: null };
}

async function audit(db, action, targetType, targetId, reason) {
  await db.prepare(
    `INSERT INTO admin_audit_log (action, target_type, target_id, reason, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).bind(action, targetType, targetId, cleanReason(reason), nowSeconds()).run();
}

/** Suspend an account by Clerk user id and/or email. Updates the
 * matching users row(s); when no row exists yet and only an email
 * is known, writes an 'email:<email>' tombstone row so the ban
 * still applies when that person signs up and links a key.
 * Returns { updated, clerkUserId } — clerkUserId is the real
 * Clerk id when one is known (for the Clerk ban call), else null.
 * Throws on missing schema (admin endpoint answers 503). */
export async function suspendUser(db, { clerkUserId, email, reason } = {}) {
  const now = nowSeconds();
  let updated = 0;
  let resolvedClerkId = clerkUserId || null;
  if (clerkUserId) {
    const res = await db.prepare(
      `UPDATE users SET status = 'suspended', suspended_at = ?,
         suspension_reason = ?, updated_at = ?
       WHERE clerk_user_id = ?`
    ).bind(now, cleanReason(reason), now, clerkUserId).run();
    updated += (res?.meta?.changes) || 0;
  }
  if (email) {
    const res = await db.prepare(
      `UPDATE users SET status = 'suspended', suspended_at = ?,
         suspension_reason = ?, updated_at = ?
       WHERE lower(email) = lower(?)`
    ).bind(now, cleanReason(reason), now, email).run();
    updated += (res?.meta?.changes) || 0;
    if (!resolvedClerkId) {
      const row = await db.prepare(
        "SELECT clerk_user_id FROM users WHERE lower(email) = lower(?)"
      ).bind(email).first();
      if (row && row.clerk_user_id && !row.clerk_user_id.startsWith("email:")) {
        resolvedClerkId = row.clerk_user_id;
      }
    }
  }
  if (updated === 0 && email) { // also when a clerk id was given but no row exists yet
    // Pre-emptive ban: no account row yet. The tombstone's
    // clerk_user_id can never collide with a real Clerk id
    // (those start with "user_"), and enforcement checks by email.
    await db.prepare(
      `INSERT INTO users (clerk_user_id, email, licence_key_hash, tier,
         status, suspended_at, suspension_reason, created_at, updated_at)
       VALUES (?, ?, NULL, 'free', 'suspended', ?, ?, ?, ?)
       ON CONFLICT(clerk_user_id) DO UPDATE SET
         status = 'suspended', suspended_at = excluded.suspended_at,
         suspension_reason = excluded.suspension_reason,
         updated_at = excluded.updated_at`
    ).bind(`email:${email}`, email, now, cleanReason(reason), now, now).run();
    updated = 1;
  }
  await audit(db, "suspend_user", "user", clerkUserId || email, reason);
  return { updated, clerkUserId: resolvedClerkId };
}

/** Unsuspend an account (mirror of suspendUser; also clears any
 * 'email:' tombstone for the address). */
export async function unsuspendUser(db, { clerkUserId, email, reason } = {}) {
  const now = nowSeconds();
  let updated = 0;
  let resolvedClerkId = clerkUserId || null;
  if (clerkUserId) {
    const res = await db.prepare(
      `UPDATE users SET status = 'active', suspended_at = NULL,
         suspension_reason = NULL, updated_at = ?
       WHERE clerk_user_id = ?`
    ).bind(now, clerkUserId).run();
    updated += (res?.meta?.changes) || 0;
  }
  if (email) {
    const res = await db.prepare(
      `UPDATE users SET status = 'active', suspended_at = NULL,
         suspension_reason = NULL, updated_at = ?
       WHERE lower(email) = lower(?)`
    ).bind(now, email).run();
    updated += (res?.meta?.changes) || 0;
    if (!resolvedClerkId) {
      const row = await db.prepare(
        "SELECT clerk_user_id FROM users WHERE lower(email) = lower(?)"
      ).bind(email).first();
      if (row && row.clerk_user_id && !row.clerk_user_id.startsWith("email:")) {
        resolvedClerkId = row.clerk_user_id;
      }
    }
  }
  await audit(db, "unsuspend_user", "user", clerkUserId || email, reason);
  return { updated, clerkUserId: resolvedClerkId };
}

/** Suspend licence(s) by key prefix (one licence) or buyer email
 * (every licence that email bought). Only active -> suspended;
 * revoked/refunded rows are left exactly as they are. */
export async function suspendLicence(db, { keyPrefix, email, reason } = {}) {
  const now = nowSeconds();
  let res;
  if (keyPrefix) {
    res = await db.prepare(
      `UPDATE licences SET status = 'suspended', suspended_at = ?,
         suspension_reason = ?
       WHERE key_prefix = ? AND status = 'active'`
    ).bind(now, cleanReason(reason), keyPrefix).run();
  } else {
    res = await db.prepare(
      `UPDATE licences SET status = 'suspended', suspended_at = ?,
         suspension_reason = ?
       WHERE lower(email) = lower(?) AND status = 'active'`
    ).bind(now, cleanReason(reason), email).run();
  }
  await audit(db, "suspend_licence", "licence", keyPrefix || email, reason);
  return { updated: (res?.meta?.changes) || 0 };
}

/** Unsuspend licence(s): suspended -> active only. A revoked or
 * refunded licence stays revoked/refunded — unsuspend is not a
 * resurrection path. */
export async function unsuspendLicence(db, { keyPrefix, email, reason } = {}) {
  let res;
  if (keyPrefix) {
    res = await db.prepare(
      `UPDATE licences SET status = 'active', suspended_at = NULL,
         suspension_reason = NULL
       WHERE key_prefix = ? AND status = 'suspended'`
    ).bind(keyPrefix).run();
  } else {
    res = await db.prepare(
      `UPDATE licences SET status = 'active', suspended_at = NULL,
         suspension_reason = NULL
       WHERE lower(email) = lower(?) AND status = 'suspended'`
    ).bind(email).run();
  }
  await audit(db, "unsuspend_licence", "licence", keyPrefix || email, reason);
  return { updated: (res?.meta?.changes) || 0 };
}
