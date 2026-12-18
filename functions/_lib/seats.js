// Studio seat invites (feature-gap audit 2026-12-15 §2.3).
//
// A Studio account — subscription OR linked one-time licence —
// owns a pool of 5 seats total (owner + up to 4 invitees).
// The owner invites by email; the invitee signs in with that
// email and gets Studio caps while (a) the invite is pending/
// active and (b) the owner still holds Studio. Revoking frees
// the seat immediately; the owner's subscription lapsing or
// licence being revoked ends member caps on the next request
// (entitlement is re-checked, never cached in the invite row).
//
// This replaces key-sharing for account holders: nobody pastes
// the owner's licence key. The old licence-link seat count in
// link-licence.js still guards direct key links.
//
// Table seat_invites is created lazily (pack_uploads pattern)
// so a preview deploy works before migration 0014 is applied
// by hand; the migration file is the durable record.
import { effectiveTier } from "./subscription.js";
import { isUserSuspended } from "./suspension.js";

export const SEATS_INCLUDED = 5; // pricing.yaml studio/bundle seats
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(email) {
  const e = String(email || "").trim().toLowerCase();
  return EMAIL_RE.test(e) ? e : null;
}

export async function ensureSeatTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS seat_invites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_clerk_id TEXT NOT NULL,
    owner_email TEXT,
    invitee_email TEXT NOT NULL,
    member_clerk_id TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    claimed_at INTEGER,
    revoked_at INTEGER,
    UNIQUE(owner_clerk_id, invitee_email))`).run();
  await db.prepare(
    "CREATE INDEX IF NOT EXISTS idx_seat_invites_invitee ON seat_invites (invitee_email)"
  ).run();
  await db.prepare(
    "CREATE INDEX IF NOT EXISTS idx_seat_invites_member ON seat_invites (member_clerk_id)"
  ).run();
}

/** Does this account currently hold Studio (sub or linked
 * licence)? Passes/admin grants do NOT create seat pools —
 * seats are sold with Studio plans, not passes. */
export async function ownerEntitlement(db, { clerkUserId, email } = {}) {
  let licenceTier = "free";
  try {
    const user = await db.prepare(
      "SELECT tier, licence_key_hash FROM users WHERE clerk_user_id = ?"
    ).bind(clerkUserId || null).first();
    if (user && user.licence_key_hash) {
      const lic = await db.prepare(
        "SELECT tier, status FROM licences WHERE key_hash = ?"
      ).bind(user.licence_key_hash).first();
      if (lic) licenceTier = lic.status === "active" ? lic.tier : "free";
      else licenceTier = user.tier || "free"; // pre-sync licence
    }
  } catch (e) { /* missing tables: subscription check still runs */ }
  let eff = { tier: licenceTier === "bundle" ? "studio" : licenceTier, source: "licence" };
  try {
    eff = await effectiveTier(db, { clerkUserId, email, licenceTier });
  } catch (e) { /* licence tier stands */ }
  const studio = eff.tier === "studio";
  return { studio, tier: eff.tier, source: studio ? eff.source : null };
}

export async function listOwnerSeats(db, ownerClerkId) {
  await ensureSeatTable(db);
  const res = await db.prepare(
    `SELECT id, invitee_email, member_clerk_id, status, created_at, claimed_at
     FROM seat_invites WHERE owner_clerk_id = ? AND status != 'revoked'
     ORDER BY created_at ASC`
  ).bind(ownerClerkId).all();
  return (res && res.results) || [];
}

/** Invite (or re-invite after revoke). Returns {ok, seat?, used,
 * included, error?, status?}. Owner counts as seat 1. */
export async function inviteSeat(db, owner, rawEmail) {
  const email = normalizeEmail(rawEmail);
  if (!email) return { ok: false, status: 400, error: "Enter a valid email address to invite." };
  if (owner.email && email === String(owner.email).toLowerCase()) {
    return { ok: false, status: 400, error: "That is your own email — you already hold the first seat." };
  }
  await ensureSeatTable(db);
  const existing = await db.prepare(
    "SELECT id, status FROM seat_invites WHERE owner_clerk_id = ? AND invitee_email = ?"
  ).bind(owner.clerkUserId, email).first();
  if (existing && existing.status !== "revoked") {
    const seats = await listOwnerSeats(db, owner.clerkUserId);
    return { ok: true, duplicate: true, used: seats.length + 1, included: SEATS_INCLUDED,
      seat: { id: existing.id, email, status: existing.status } };
  }
  const seats = await listOwnerSeats(db, owner.clerkUserId);
  if (seats.length + 1 >= SEATS_INCLUDED) {
    return { ok: false, status: 403, used: seats.length + 1, included: SEATS_INCLUDED,
      error: `All ${SEATS_INCLUDED} seats are in use — revoke a seat before inviting someone else.` };
  }
  const now = Math.floor(Date.now() / 1000);
  if (existing) { // revoked row: revive it, member link cleared
    await db.prepare(
      `UPDATE seat_invites SET status = 'pending', member_clerk_id = NULL,
       owner_email = ?, created_at = ?, claimed_at = NULL, revoked_at = NULL
       WHERE id = ?`
    ).bind(owner.email || null, now, existing.id).run();
    return { ok: true, used: seats.length + 2, included: SEATS_INCLUDED,
      seat: { id: existing.id, email, status: "pending" } };
  }
  const ins = await db.prepare(
    `INSERT INTO seat_invites
     (owner_clerk_id, owner_email, invitee_email, status, created_at)
     VALUES (?, ?, ?, 'pending', ?)`
  ).bind(owner.clerkUserId, owner.email || null, email, now).run();
  return { ok: true, used: seats.length + 2, included: SEATS_INCLUDED,
    seat: { id: (ins && ins.meta && ins.meta.last_row_id) || null, email, status: "pending" } };
}

export async function revokeSeat(db, ownerClerkId, rawEmail) {
  const email = normalizeEmail(rawEmail);
  if (!email) return { ok: false, status: 400, error: "Enter the email whose seat should be revoked." };
  await ensureSeatTable(db);
  const res = await db.prepare(
    `UPDATE seat_invites SET status = 'revoked', revoked_at = ?
     WHERE owner_clerk_id = ? AND invitee_email = ? AND status != 'revoked'`
  ).bind(Math.floor(Date.now() / 1000), ownerClerkId, email).run();
  const changed = !!(res && res.meta && res.meta.changes > 0);
  const seats = await listOwnerSeats(db, ownerClerkId);
  return { ok: true, revoked: changed, used: seats.length + 1, included: SEATS_INCLUDED };
}

/** The seat this account holds on someone else's Studio plan,
 * or null. Entitlement is live: owner must still hold Studio
 * and not be suspended. `claim` stamps member_clerk_id +
 * status=active (dashboard/link reads); proxy tier resolution
 * passes claim:false to stay read-only. */
export async function seatMembership(db, { clerkUserId, email } = {}, { claim = false } = {}) {
  if (!db || (!clerkUserId && !email)) return null;
  let rows = [];
  try {
    await ensureSeatTable(db);
    const res = await db.prepare(
      `SELECT id, owner_clerk_id, owner_email, invitee_email, member_clerk_id, status
       FROM seat_invites
       WHERE status != 'revoked'
         AND (member_clerk_id = ? OR lower(invitee_email) = lower(?))
       ORDER BY created_at ASC`
    ).bind(clerkUserId || null, email || "").all();
    rows = (res && res.results) || [];
  } catch (e) { return null; }
  // Every invite is checked: an earlier invite from an owner who
  // lapsed / was suspended must not mask a later live invite.
  let row = null;
  for (const candidate of rows) {
    if (candidate.owner_clerk_id === clerkUserId) continue; // own pool
    try {
      if (await isUserSuspended(db, {
        clerkUserId: candidate.owner_clerk_id, email: candidate.owner_email,
      })) continue;
    } catch (e) { /* suspension table absent: entitlement decides */ }
    const owner = await ownerEntitlement(db, {
      clerkUserId: candidate.owner_clerk_id, email: candidate.owner_email,
    });
    if (owner.studio) { row = candidate; break; }
  }
  if (!row) return null;
  let status = row.status;
  if (claim && clerkUserId && (row.member_clerk_id !== clerkUserId || status !== "active")) {
    try {
      await db.prepare(
        `UPDATE seat_invites SET member_clerk_id = ?, status = 'active',
         claimed_at = COALESCE(claimed_at, ?) WHERE id = ?`
      ).bind(clerkUserId, Math.floor(Date.now() / 1000), row.id).run();
      status = "active";
    } catch (e) { /* claim stamp is cosmetic; entitlement stands */ }
  }
  return { tier: "studio", status, owner_email: row.owner_email || null,
    invitee_email: row.invitee_email };
}
