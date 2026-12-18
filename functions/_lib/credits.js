// Text-fetch credits — shared ledger + Clerk metadata mirror
// (issue #32). Used by the Stripe webhook (top-up crediting +
// refund reversal), GET /api/credits/balance and POST
// /api/credits/spend. No route here — files under functions/_lib/
// are ignored by the Pages Functions router.
//
// DESIGN (docs/credits-ledger.md):
//   - D1 credit_ledger (migration 0008) is the AUTHORITY.
//     Append-only rows; balance = SUM(delta). A row is owned by a
//     Clerk account (clerk_user_id) when known, else by the buyer
//     email with clerk_user_id NULL until the buyer signs in and
//     the balance endpoint claims it.
//   - Clerk public_metadata.credits_balance is a DISPLAY mirror
//     only (the dashboard reads it fast; the server never trusts
//     it). D1 wins on drift; the balance endpoint repairs it.
//   - Credits never expire. 1 credit = 1 post text fetched beyond
//     the tier's included fetch_text cap (pricing.yaml).
//   - Subscription monthly grants (issue #33) use kind 'grant';
//     this file defines the kind but no writer yet.
//
// CONSTANTS mirror pricing.yaml — keep in sync (tests/test_credits.py
// asserts CREDITS_PER_TOPUP == pricing.yaml launch.topup_credits and
// FETCH_TEXT_INCLUDED == plans.py PLAN_CAPS[*]['fetch_text']).
// sync_pricing.py does not generate Function code, so the check is
// a test, not a generator.
export const CREDITS_PER_TOPUP = 500;
export const TOPUP_PRICE = 15;
export const FETCH_TEXT_INCLUDED = { free: 2, starter: 100, pro: 1000, studio: 10000 };

function isNoSuchTable(err) {
  return /no such table/i.test(err?.message || "");
}

/** Balance for an account: SUM(delta) over its rows. A row belongs
 * to the account either by clerk_user_id or, while unclaimed, by
 * email. The two branches never overlap (claimed rows have a
 * clerk_user_id, so the email branch stops matching them), so no
 * row is ever counted twice. Throws on a missing table — the
 * caller turns that into a 500 so Stripe retries a top-up. */
export async function creditBalance(db, clerkUserId, email) {
  if (!clerkUserId && !email) return 0;
  const row = await db.prepare(
    `SELECT COALESCE(SUM(delta), 0) AS balance FROM credit_ledger
     WHERE clerk_user_id = ? OR (clerk_user_id IS NULL AND lower(email) = lower(?))`
  ).bind(clerkUserId || null, email || null).first();
  return (row && row.balance) || 0;
}

/** Stamp unclaimed (guest) rows for this email with the Clerk user
 * id, so they belong to the account from now on. Returns the count
 * stamped. Safe to call on every balance read — already-claimed
 * rows are untouched. */
export async function claimPendingCredits(db, clerkUserId, email) {
  if (!clerkUserId || !email) return 0;
  const res = await db.prepare(
    `UPDATE credit_ledger SET clerk_user_id = ?
     WHERE clerk_user_id IS NULL AND lower(email) = lower(?)`
  ).bind(clerkUserId, email).run();
  return (res && res.meta && res.meta.changes) || 0;
}

/** Insert one ledger row. `ref` is the idempotency key (Stripe
 * session id / CLI per-run UUID / refund event id) — a redelivery
 * with the same ref is a no-op ({inserted: false, duplicate:
 * true}) thanks to the UNIQUE partial index on ref. Returns
 * {inserted, duplicate}. Throws on a missing table. */
export async function insertCredit(db, entry) {
  const now = Math.floor(Date.now() / 1000);
  const res = await db.prepare(
    `INSERT OR IGNORE INTO credit_ledger
     (clerk_user_id, email, delta, kind, ref, stripe_session_id,
      stripe_payment_intent, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    entry.clerkUserId || null, entry.email, entry.delta, entry.kind,
    entry.ref || null, entry.sessionId || null,
    entry.paymentIntent || null, entry.note || null, now,
  ).run();
  const inserted = !!(res && res.meta && res.meta.changes > 0);
  return { inserted, duplicate: !inserted };
}

/** Clerk user id for an email, from the linked-account table
 * (migration 0002) — null when the buyer has never linked a key or
 * signed in on the dashboard. The webhook credits by email in
 * that case and the balance endpoint claims the rows later. */
export async function findClerkUserIdByEmail(db, email) {
  if (!email) return null;
  try {
    const row = await db.prepare(
      "SELECT clerk_user_id FROM users WHERE lower(email) = lower(?)"
    ).bind(email).first();
    return (row && row.clerk_user_id) || null;
  } catch (e) {
    if (isNoSuchTable(e)) return null; // migration 0002 not applied
    throw e;
  }
}

/** Spend math — pure, unit-tested. fetched = post texts actually
 * fetched in this run; included = the tier's fetch_text cap for
 * the run; balance = the account's current credits. Only the
 * excess over the included cap costs credits, and a spend never
 * takes the balance below zero: a shortfall is reported honestly
 * (the run already happened — the CLI fetched the text — so the
 * debit is clamped, not refused). */
export function spendableDebit(fetched, included, balance) {
  const excess = Math.max(0, (fetched || 0) - (included || 0));
  const debit = Math.min(excess, Math.max(0, balance || 0));
  return { debit, shortfall: excess - debit, excess };
}

/** Read the metadata mirror for an account. Returns the integer
 * balance or null when absent / unreadable / not a number. Never
 * throws — a failed read just means "unknown, recompute from D1". */
export async function readCreditsMetadata(env, clerkUserId) {
  if (!env.CLERK_SECRET_KEY || !clerkUserId) return null;
  try {
    const res = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(clerkUserId)}`, {
      headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
    });
    if (!res.ok) return null;
    const user = await res.json().catch(() => ({}));
    const v = user?.public_metadata?.credits_balance;
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

/** Write the metadata mirror. PATCH /v1/users/{id}/metadata
 * deep-merges (current Clerk BAPI, API version 2026-05-12+). On
 * 404/400 (an older instance without the dedicated endpoint) fall
 * back to PATCH /v1/users/{id} with public_metadata (the
 * pre-2026-05-12 shape, which merges). Never throws: a failed
 * write is {ok: false, reason} and the D1 ledger stays the
 * authority — the next balance read repairs it. */
export async function syncCreditsMetadata(env, clerkUserId, balance) {
  if (!env.CLERK_SECRET_KEY || !clerkUserId) {
    return { ok: false, reason: "CLERK_SECRET_KEY or user id missing — metadata mirror skipped" };
  }
  const body = JSON.stringify({
    public_metadata: {
      credits_balance: balance,
      credits_updated_at: new Date().toISOString(),
    },
  });
  try {
    let res = await fetch(
      `https://api.clerk.com/v1/users/${encodeURIComponent(clerkUserId)}/metadata`,
      { method: "PATCH", headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}`, "Content-Type": "application/json" }, body },
    );
    if (res.ok) return { ok: true, method: "PATCH /v1/users/{id}/metadata" };
    if (res.status === 404 || res.status === 400) {
      res = await fetch(
        `https://api.clerk.com/v1/users/${encodeURIComponent(clerkUserId)}`,
        { method: "PATCH", headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}`, "Content-Type": "application/json" }, body },
      );
      if (res.ok) return { ok: true, method: "PATCH /v1/users/{id} (legacy)" };
      return { ok: false, reason: `Clerk metadata write failed (legacy fallback ${res.status})` };
    }
    return { ok: false, reason: `Clerk metadata write failed (${res.status})` };
  } catch (e) {
    return { ok: false, reason: `Clerk metadata write failed: ${e?.message || e}` };
  }
}

/** Reverse a refunded top-up: find the credit row(s) bought with
 * this payment intent and debit the credits back — up to the
 * current balance, never below zero. A buyer who already spent
 * some of the 500 keeps the spent part (they used the product);
 * the rest comes back. Idempotent on the refund event id (a
 * redelivered charge.refunded returns duplicate:true, no second
 * debit). Returns {reversed, debited, reason?} — reversed 0 when
 * the charge was not a top-up or nothing was left to take back. */
export async function reverseTopupByPaymentIntent(db, eventId, paymentIntent) {
  if (!paymentIntent) return { reversed: 0, debited: 0, reason: "no payment_intent" };
  let rows;
  try {
    rows = await db.prepare(
      `SELECT clerk_user_id, email FROM credit_ledger
       WHERE stripe_payment_intent = ? AND kind = 'topup'`
    ).bind(paymentIntent).all();
  } catch (e) {
    if (/no such table/i.test(e?.message || "")) {
      return { reversed: 0, debited: 0, reason: "credit_ledger table missing — apply migrations/0008_credit_ledger.sql" };
    }
    throw e;
  }
  const found = (rows && rows.results) || [];
  if (found.length === 0) return { reversed: 0, debited: 0, reason: "no top-up credit row for this payment_intent" };
  // A dispute followed by a refund (or vice versa) fires this
  // twice with different event ids — the ref idempotency above
  // does not catch that pair, and the second call would debit
  // another 500 out of unrelated credits. One reversal per
  // payment intent, ever.
  const prior = await db.prepare(
    `SELECT id FROM credit_ledger
     WHERE stripe_payment_intent = ? AND kind = 'refund' LIMIT 1`
  ).bind(paymentIntent).first();
  if (prior) return { reversed: 0, debited: 0, duplicate: true,
    reason: "top-up already reversed for this payment_intent" };
  let debited = 0;
  for (const r of found) {
    const balance = await creditBalance(db, r.clerk_user_id, r.email);
    const take = Math.min(CREDITS_PER_TOPUP, Math.max(0, balance));
    if (take === 0) continue;
    const inserted = await insertCredit(db, {
      clerkUserId: r.clerk_user_id, email: r.email, delta: -take,
      kind: "refund", ref: eventId, paymentIntent,
      note: `refunded top-up (${CREDITS_PER_TOPUP} credits) — ${take} debited back, balance was ${balance}`,
    });
    if (inserted.inserted) debited += take;
  }
  return { reversed: found.length, debited };
}

/** Atomically debit `amount` credits: the balance check lives
 * inside the INSERT, so concurrent spends cannot both pass a
 * read-then-debit check and drive the balance negative.
 * Returns {inserted, duplicate, insufficient}. Idempotent on ref:
 * a duplicate ref reports duplicate, never insufficient. */
export async function debitCredits(db, entry) {
  const amount = Math.floor(entry.amount || 0);
  if (!(amount > 0)) return { inserted: false, duplicate: false, insufficient: false };
  const now = Math.floor(Date.now() / 1000);
  const res = await db.prepare(
    `INSERT OR IGNORE INTO credit_ledger
     (clerk_user_id, email, delta, kind, ref, stripe_session_id,
      stripe_payment_intent, note, created_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
     WHERE (SELECT COALESCE(SUM(delta), 0) FROM credit_ledger
            WHERE clerk_user_id = ? OR (clerk_user_id IS NULL AND lower(email) = lower(?))) >= ?`
  ).bind(
    entry.clerkUserId || null, entry.email || null, -amount,
    entry.kind || "spend", entry.ref || null, entry.sessionId || null,
    entry.paymentIntent || null, entry.note || null, now,
    entry.clerkUserId || null, entry.email || null, amount,
  ).run();
  if (res && res.meta && res.meta.changes > 0) {
    return { inserted: true, duplicate: false, insufficient: false };
  }
  // No row landed: either the ref already exists (duplicate) or
  // the balance could not cover the debit (insufficient).
  if (entry.ref) {
    const seen = await db.prepare(
      "SELECT id FROM credit_ledger WHERE ref = ?").bind(entry.ref).first();
    if (seen) return { inserted: false, duplicate: true, insufficient: false };
  }
  return { inserted: false, duplicate: false, insufficient: true };
}
