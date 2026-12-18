// Subscription entitlement + persistence (issue #33) — the one
// place that knows what a Stripe subscription row entitles an
// account to, so the webhook, the dashboard and the proxies never
// drift apart. No route here — files under functions/_lib/ are
// ignored by the Pages Functions router.
//
// MODEL (docs/pricing-features.md §6, John's decision 2026-11-27):
// subscriptions are the main model, one-time packs alongside.
// Effective tier = max(subscription tier while entitled, owned
// one-time licence tier). Lapse: tier kept to the end of the paid
// period, then drops to free or the owned pack tier. A failed
// payment gets a 7-day grace (grace_until) before entitlement ends.
// Studio sub evidence reports: 10/month while subscribed, tracked
// on the subscription row (reports_used_period /
// reports_period_start); one-time Studio keeps licences.
// reports_used (10 total). The counters never mix.
//
// Rows are owned by clerk_user_id when checkout carried it, else
// email-keyed with clerk_user_id NULL until claimed on sign-in —
// the credit_ledger pattern (migration 0008). Migration 0006 may
// not be applied yet: reads degrade to "no subscription" and
// writes throw a tagged error the webhook turns into a 500 so
// Stripe retries once the table exists.
import { FETCH_TEXT_INCLUDED, insertCredit } from "./credits.js";
import { normalizePeriod, normalizeTier, resolvePrice } from "./stripe-tier.js";

export const TIER_RANK = { free: 0, starter: 1, pro: 2, studio: 3 };
export const GRACE_DAYS = 7;
export const STUDIO_SUB_REPORTS_PER_MONTH = 10;

export function maxTier(a, b) {
  const norm = (t) => t === "bundle" ? "studio"
    : TIER_RANK[t] != null ? t : "free";
  const ta = norm(a);
  const tb = norm(b);
  return TIER_RANK[ta] >= TIER_RANK[tb] ? ta : tb;
}

/** Stripe status -> stored status. No trial at launch, but a
 * trialing subscription is entitled, so it stores as active. */
export function mapStripeStatus(status) {
  switch (String(status || "").toLowerCase()) {
    case "active": case "trialing": return "active";
    case "past_due": case "paused": return "past_due";
    case "canceled": case "incomplete_expired": return "canceled";
    case "unpaid": return "unpaid";
    default: return "incomplete";
  }
}

/** Pure entitlement: the tier this row grants at `nowSec`, or
 * null. Active always entitles (Stripe updates status when a
 * period lapses unpaid); canceled entitles until period end;
 * past_due entitles until the later of period end / grace end;
 * unpaid and incomplete never entitle. */
export function subscriptionEntitlement(row, nowSec) {
  if (!row || !TIER_RANK[row.tier]) return null;
  const periodEnd = row.current_period_end || 0;
  switch (row.status) {
    case "active":
      // Cancel-at-period-end whose period has run out is ended,
      // even if the subscription.deleted event was missed/delayed
      // and the stored status still says active.
      if (row.cancel_at_period_end && periodEnd && nowSec >= periodEnd) {
        return null;
      }
      return row.tier;
    case "canceled": return nowSec < periodEnd ? row.tier : null;
    case "past_due":
      return nowSec < Math.max(periodEnd, row.grace_until || 0) ? row.tier : null;
    default: return null;
  }
}

/** Grace end after a failed payment: now + 7 days, but an
 * existing grace is never extended by Stripe's retries — the
 * 7 days run from the FIRST failure. */
export function graceUntil(existingGraceUntil, nowSec) {
  if (existingGraceUntil && existingGraceUntil > 0) return existingGraceUntil;
  return nowSec + GRACE_DAYS * 86400;
}

/** Studio-sub evidence allowance, pure. The monthly window rolls
 * lazily from reports_period_start (calendar months), so an
 * annual subscription still refreshes monthly without an invoice.
 * Returns {included, used, remaining, periodStart} — when the
 * window has rolled, used reads 0 and periodStart is the new
 * anchor the caller persists on next consume. */
export function reportsAllowance(row, nowSec) {
  const included = row && row.tier === "studio" ? STUDIO_SUB_REPORTS_PER_MONTH : 0;
  let start = (row && row.reports_period_start) || null;
  let used = (row && row.reports_used_period) || 0;
  if (!Number.isFinite(nowSec) || (start && !Number.isFinite(Number(start)))) {
    return { included, used, remaining: Math.max(0, included - used), periodStart: null };
  }
  if (start) start = Number(start);
  if (!start && included) {
    // No anchor yet (checkout row before its first invoice):
    // anchor at now so the first consume persists a start and
    // the month can roll — a null start never rolled, so the
    // 10 reports were once-ever instead of monthly.
    start = nowSec;
  } else if (start) {
    const anchor = new Date(start * 1000);
    const anchorDay = anchor.getUTCDate();
    let months = 0;
    while (true) {
      // Add months from the ORIGINAL anchor, clamping the day
      // to the target month (Jan 31 -> Feb 28 -> Mar 31, not
      // the Mar 3 overflow / Mar 28 drift setUTCMonth gives).
      const next = new Date(Date.UTC(
        anchor.getUTCFullYear(), anchor.getUTCMonth() + months + 1, 1,
        anchor.getUTCHours(), anchor.getUTCMinutes(),
        anchor.getUTCSeconds()));
      const lastDay = new Date(Date.UTC(
        next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
      next.setUTCDate(Math.min(anchorDay, lastDay));
      if (Math.floor(next.getTime() / 1000) > nowSec) break;
      months += 1;
      used = 0;
      start = Math.floor(next.getTime() / 1000);
    }
  }
  return { included, used, remaining: Math.max(0, included - used), periodStart: start };
}

function isNoSuchTable(err) {
  return /no such table/i.test(err?.message || "");
}

export class SubscriptionsTableMissing extends Error {
  constructor() {
    super("subscriptions table missing — apply migrations/0006_subscriptions.sql");
    this.code = "subscriptions_table_missing";
  }
}

const COLUMNS = `id, clerk_user_id, email, stripe_customer_id,
  stripe_subscription_id, stripe_price_id, tier, billing_period,
  status, current_period_end, cancel_at_period_end, grace_until,
  reports_used_period, reports_period_start, created_at, updated_at`;

export async function findSubscription(db, stripeSubscriptionId) {
  if (!stripeSubscriptionId) return null;
  try {
    return await db.prepare(
      `SELECT ${COLUMNS} FROM subscriptions WHERE stripe_subscription_id = ?`
    ).bind(stripeSubscriptionId).first();
  } catch (e) {
    if (isNoSuchTable(e)) return null;
    throw e;
  }
}

/** Insert or update a subscription row by stripe_subscription_id.
 * Null fields never overwrite stored ones (a subscription.updated
 * event carries no email/clerk id; checkout filled those in).
 * Throws SubscriptionsTableMissing when 0006 is not applied. */
export async function upsertSubscription(db, fields, nowSec) {
  const now = nowSec || Math.floor(Date.now() / 1000);
  try {
    await db.prepare(
      `INSERT INTO subscriptions (clerk_user_id, email, stripe_customer_id,
         stripe_subscription_id, stripe_price_id, tier, billing_period,
         status, current_period_end, cancel_at_period_end, grace_until,
         created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(stripe_subscription_id) DO UPDATE SET
         clerk_user_id = COALESCE(excluded.clerk_user_id, subscriptions.clerk_user_id),
         email = COALESCE(excluded.email, subscriptions.email),
         stripe_customer_id = COALESCE(excluded.stripe_customer_id, subscriptions.stripe_customer_id),
         stripe_price_id = COALESCE(excluded.stripe_price_id, subscriptions.stripe_price_id),
         tier = excluded.tier,
         billing_period = excluded.billing_period,
         status = excluded.status,
         current_period_end = COALESCE(excluded.current_period_end, subscriptions.current_period_end),
         cancel_at_period_end = excluded.cancel_at_period_end,
         grace_until = excluded.grace_until,
         updated_at = excluded.updated_at`
    ).bind(
      fields.clerkUserId || null, fields.email || null,
      fields.stripeCustomerId || null, fields.stripeSubscriptionId,
      fields.stripePriceId || null, fields.tier,
      fields.billingPeriod || "month", fields.status || "incomplete",
      fields.currentPeriodEnd || null,
      fields.cancelAtPeriodEnd ? 1 : 0,
      fields.graceUntil != null ? fields.graceUntil : null,
      now, now,
    ).run();
  } catch (e) {
    if (isNoSuchTable(e)) throw new SubscriptionsTableMissing();
    throw e;
  }
  return findSubscription(db, fields.stripeSubscriptionId);
}

/** Effective tier for an account: max(entitled subscription tier,
 * owned one-time licence tier). Rows match by clerk_user_id, or
 * unclaimed by email (the credits claim pattern). A missing
 * subscriptions table degrades to the licence tier alone.
 * Returns {tier, source: 'subscription'|'licence'|'free',
 * subscription: row|null}. */
export async function effectiveTier(db, { clerkUserId, email, licenceTier, now } = {}) {
  const nowSec = now || Math.floor(Date.now() / 1000);
  const owned = maxTier(licenceTier, "free"); // bundle -> studio
  let rows = [];
  try {
    const res = await db.prepare(
      `SELECT ${COLUMNS} FROM subscriptions
       WHERE clerk_user_id = ?
          OR (clerk_user_id IS NULL AND lower(email) = lower(?))`
    ).bind(clerkUserId || null, email || null).all();
    rows = (res && res.results) || [];
  } catch (e) {
    if (!isNoSuchTable(e)) throw e;
  }
  let best = null;
  for (const row of rows) {
    const entitled = subscriptionEntitlement(row, nowSec);
    if (entitled && (!best || TIER_RANK[entitled] > TIER_RANK[best.tier])) {
      best = { tier: entitled, row };
    }
  }
  const tier = maxTier(best ? best.tier : "free", owned);
  return {
    tier,
    source: best && TIER_RANK[best.tier] >= TIER_RANK[owned] && tier !== "free"
      ? "subscription" : (tier === "free" ? "free" : "licence"),
    subscription: best ? best.row : null,
  };
}

/** Tier + period for a Stripe subscription object: subscription
 * metadata first (Payment Links carry it via subscription_data),
 * then the price-id map, then the price's recurring interval. */
export function subscriptionPlan(sub, env) {
  const item = sub?.items?.data?.[0] || null;
  const price = item?.price || null;
  const mapped = price?.id ? resolvePrice(price.id, env) : null;
  const tier = normalizeTier(sub?.metadata?.tier) || (mapped && mapped.tier) || null;
  const period = normalizePeriod(sub?.metadata?.billing_period || sub?.metadata?.period)
    || (mapped && mapped.period)
    || normalizePeriod(price?.recurring?.interval)
    || "month";
  let currentPeriodEnd = sub?.current_period_end || item?.current_period_end || null;
  // Immediate cancellation (deleted / canceled now, not at period
  // end): entitlement ends at canceled_at, even though Stripe
  // leaves current_period_end at the would-be period end.
  if (mapStripeStatus(sub?.status) === "canceled" && sub?.canceled_at
      && !sub?.cancel_at_period_end) {
    currentPeriodEnd = Math.min(currentPeriodEnd || sub.canceled_at, sub.canceled_at);
  }
  return {
    tier: tier === "topup" ? null : tier,
    billingPeriod: period,
    priceId: price?.id || null,
    currentPeriodEnd,
  };
}

/** Monthly text-fetch credits for a paid subscription invoice:
 * the tier's fetch_text cap per month (pricing.yaml), times the
 * months in the billing period (annual grants 12 months up front;
 * credits never expire). Idempotent on the invoice id via the
 * ledger ref. Returns insertCredit's {inserted, duplicate} plus
 * the amount. */
export async function grantSubscriptionCredits(db, row, invoiceId) {
  const perMonth = FETCH_TEXT_INCLUDED[row.tier] || 0;
  const months = row.billing_period === "year" ? 12 : 1;
  const amount = perMonth * months;
  if (!amount || !invoiceId) return { inserted: false, duplicate: false, amount: 0 };
  const res = await insertCredit(db, {
    clerkUserId: row.clerk_user_id, email: row.email, delta: amount,
    kind: "grant", ref: `grant:${invoiceId}`,
    note: `${row.tier} subscription ${row.billing_period}ly grant — ${amount} text-fetch credits`,
  });
  return { ...res, amount };
}

/** Clerk user id carried by a Checkout Session: session metadata
 * (set by our own checkout creation) or client_reference_id
 * (Payment Links append ?client_reference_id=...). Null = guest. */
export function clerkUserIdFromSession(session) {
  // Metadata only: client_reference_id rides on the Payment Link
  // URL, so anyone can put another account's id there and attach
  // a purchase (or a once-per-account pass) to that account.
  // Guest/payment-link buyers still claim by checkout email.
  const fromMeta = session?.metadata?.clerk_user_id;
  if (typeof fromMeta === "string" && fromMeta.startsWith("user_")) return fromMeta;
  return null;
}

/** Zero-paste link: upsert the users row (migration 0002) so the
 * account shows its tier on next sign-in without pasting a key.
 * licenceKeyHash is set for one-time purchases, left untouched
 * for subscriptions. Missing users table = no-op (returns false);
 * the subscription/licence row still carries the email for the
 * later claim path. */
export async function linkUser(db, { clerkUserId, email, tier, licenceKeyHash }, nowSec) {
  if (!clerkUserId || !email) return false;
  const now = nowSec || Math.floor(Date.now() / 1000);
  try {
    // users.tier is the LICENCE tier. A subscription checkout must
    // not write its tier there — tier.js reads users.tier as the
    // owned tier, so a lapsed sub would keep paid caps forever.
    // Sub entitlement lives in the subscriptions row only.
    await db.prepare(
      `INSERT INTO users (clerk_user_id, email, licence_key_hash, tier, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(clerk_user_id) DO UPDATE SET
         email = excluded.email,
         licence_key_hash = COALESCE(excluded.licence_key_hash, users.licence_key_hash),
         tier = CASE WHEN excluded.licence_key_hash IS NOT NULL
                     THEN excluded.tier ELSE users.tier END,
         updated_at = excluded.updated_at`
    ).bind(clerkUserId, email, licenceKeyHash || null,
      licenceKeyHash ? (tier || "free") : "free", now, now).run();
    return true;
  } catch (e) {
    if (isNoSuchTable(e)) return false;
    throw e;
  }
}

/** Fields for upsertSubscription from a Stripe subscription
 * object (customer.subscription.* events). extra carries what
 * the object lacks (email / clerk id from checkout). */
export function subscriptionFieldsFromStripe(sub, env, extra = {}) {
  const plan = subscriptionPlan(sub, env);
  return {
    clerkUserId: extra.clerkUserId
      || (typeof sub?.metadata?.clerk_user_id === "string" ? sub.metadata.clerk_user_id : null),
    email: extra.email || null,
    stripeCustomerId: typeof sub?.customer === "string" ? sub.customer : sub?.customer?.id || null,
    stripeSubscriptionId: sub?.id,
    stripePriceId: plan.priceId,
    tier: plan.tier,
    billingPeriod: plan.billingPeriod,
    status: mapStripeStatus(sub?.status),
    currentPeriodEnd: plan.currentPeriodEnd,
    cancelAtPeriodEnd: !!sub?.cancel_at_period_end,
    graceUntil: extra.graceUntil != null ? extra.graceUntil : null,
  };
}

function invoiceSubscriptionId(invoice) {
  if (typeof invoice?.subscription === "string") return invoice.subscription;
  const parent = invoice?.parent?.subscription_details?.subscription;
  if (typeof parent === "string") return parent;
  const line = invoice?.lines?.data?.[0];
  if (typeof line?.subscription === "string") return line.subscription;
  return null;
}

function invoiceLine(invoice) {
  return invoice?.lines?.data?.[0] || null;
}

function invoicePriceId(invoice) {
  const line = invoiceLine(invoice);
  return line?.price?.id
    || line?.pricing?.price_details?.price
    || null;
}

/** invoice.payment_succeeded for a subscription: activate, clear
 * grace, extend period end, reset the Studio reports month, and
 * grant monthly credits (first payment + renewals only — a
 * proration/manual invoice must not double-grant). Creates the
 * row when the invoice beats customer.subscription.created.
 * Returns {row, grant} | {ignored} | {error}. */
export async function applyInvoicePaid(db, env, invoice, nowSec) {
  const now = nowSec || Math.floor(Date.now() / 1000);
  const subId = invoiceSubscriptionId(invoice);
  if (!subId) return { ignored: "invoice has no subscription" };
  const reason = invoice?.billing_reason || "";
  let row = await findSubscription(db, subId);
  if (!row) {
    const priceId = invoicePriceId(invoice);
    const mapped = priceId ? resolvePrice(priceId, env) : null;
    if (!mapped || mapped.tier === "topup") {
      return { error: `unmapped price_id: ${priceId} — set STRIPE_PRICE_IDS` };
    }
    row = await upsertSubscription(db, {
      email: invoice?.customer_email || null,
      stripeCustomerId: typeof invoice?.customer === "string" ? invoice.customer : null,
      stripeSubscriptionId: subId, stripePriceId: priceId,
      tier: mapped.tier, billingPeriod: mapped.period || "month",
      status: "active", graceUntil: null,
    }, now);
  }
  if (row.status === "canceled") {
    // Out-of-order delivery: the subscription already ended
    // (deleted event landed first). A late invoice event must
    // not resurrect it to active-forever; the canceled row
    // still entitles until its period end on its own.
    return { ignored: "subscription already canceled", row };
  }
  const line = invoiceLine(invoice);
  // Never shorten the paid period (a proration line's period
  // can end before the subscription's actual period end).
  const periodEnd = Math.max(line?.period?.end || 0,
    row.current_period_end || 0) || null;
  const periodStart = line?.period?.start || now;
  // A plan change (portal upgrade/downgrade) shows up on the
  // invoice price before/without a subscription.updated — take
  // tier/period from the price map when it resolves, so credits
  // grant at the tier actually paid for.
  const mapped = invoicePriceId(invoice)
    ? resolvePrice(invoicePriceId(invoice), env) : null;
  row = await upsertSubscription(db, {
    clerkUserId: row.clerk_user_id, email: row.email || invoice?.customer_email || null,
    stripeCustomerId: row.stripe_customer_id,
    stripeSubscriptionId: subId,
    stripePriceId: invoicePriceId(invoice) || row.stripe_price_id,
    tier: mapped && mapped.tier !== "topup" ? mapped.tier : row.tier,
    billingPeriod: (mapped && mapped.period) || row.billing_period,
    status: "active", currentPeriodEnd: periodEnd,
    cancelAtPeriodEnd: !!row.cancel_at_period_end, graceUntil: null,
  }, now);
  // Studio reports month resets on each paid period; the lazy
  // calendar roll in reportsAllowance covers annual subs between
  // invoices. Proration/manual invoices (subscription_update)
  // must NOT reset it — that would mint a second 10/month.
  // Best-effort: a missing column must not fail payment.
  // Duplicate delivery of the same invoice carries the same
  // period start: resetting again would mint a second 10/month.
  const samePeriod = row.reports_period_start
    && Number(row.reports_period_start) === Number(periodStart);
  if ((reason === "subscription_create" || reason === "subscription_cycle") && !samePeriod) try {
    await db.prepare(
      `UPDATE subscriptions SET reports_used_period = 0,
         reports_period_start = ? WHERE stripe_subscription_id = ?`
    ).bind(periodStart, subId).run();
    row = { ...row, reports_used_period: 0, reports_period_start: periodStart };
  } catch (e) {
    if (!/no such column/i.test(e?.message || "")) throw e;
  }
  let grant = { inserted: false, duplicate: false, amount: 0 };
  if (reason === "subscription_create" || reason === "subscription_cycle") {
    grant = await grantSubscriptionCredits(db, row, invoice?.id);
  }
  return { row, grant, billingReason: reason };
}

/** invoice.payment_failed: past_due + 7-day grace from the first
 * failure. Unknown subscription = ignored (nothing to grace). */
export async function applyInvoiceFailed(db, invoice, nowSec) {
  const now = nowSec || Math.floor(Date.now() / 1000);
  const subId = invoiceSubscriptionId(invoice);
  if (!subId) return { ignored: "invoice has no subscription" };
  const row = await findSubscription(db, subId);
  if (!row) return { ignored: "unknown subscription", stripe_subscription_id: subId };
  if (row.status === "canceled") {
    // Late failure event for an ended subscription: do not
    // move it back to past_due + grace (that re-entitles it).
    return { ignored: "subscription already canceled", row };
  }
  const updated = await upsertSubscription(db, {
    clerkUserId: row.clerk_user_id, email: row.email,
    stripeCustomerId: row.stripe_customer_id,
    stripeSubscriptionId: subId, stripePriceId: row.stripe_price_id,
    tier: row.tier, billingPeriod: row.billing_period,
    status: "past_due", currentPeriodEnd: row.current_period_end,
    cancelAtPeriodEnd: !!row.cancel_at_period_end,
    graceUntil: graceUntil(row.grace_until, now),
  }, now);
  return { row: updated };
}

/** Chargeback: end entitlement immediately for every subscription
 * on the Stripe customer (period end = now, grace cleared).
 * Returns rows canceled. Missing table = 0 (nothing stored). */
export async function cancelSubscriptionsForCustomer(db, customerId, nowSec) {
  if (!customerId) return 0;
  const now = nowSec || Math.floor(Date.now() / 1000);
  try {
    const res = await db.prepare(
      `UPDATE subscriptions SET status = 'canceled',
         current_period_end = ?, grace_until = NULL,
         cancel_at_period_end = 0, updated_at = ?
       WHERE stripe_customer_id = ? AND status != 'canceled'`
    ).bind(now, now, customerId).run();
    return (res && res.meta && res.meta.changes) || 0;
  } catch (e) {
    if (isNoSuchTable(e)) return 0;
    throw e;
  }
}
