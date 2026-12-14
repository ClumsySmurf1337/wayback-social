// Stripe tier resolution for functions/api/stripe-webhook.js —
// which pack a Checkout Session bought, and how many seats it gets.
//
// Resolution order (never a guessed tier):
//   1. session.metadata.tier — the Payment Link's metadata is
//      copied onto the Checkout Session by Stripe, and all five
//      live links carry it (docs/stripe-vs-clerk.md §7).
//      "bundle" maps to "studio" (a bundle purchase mints a Studio
//      key, same as Paddle); "topup" is a text-fetch top-up, NOT a
//      licence — the caller answers it 200 + ignored (credits have
//      no ledger yet; see docs/stripe-webhook.md).
//   2. Line items via the Stripe API (GET /v1/checkout/sessions/
//      {id}/line_items, STRIPE_SECRET_KEY) -> price id ->
//      STRIPE_PRICE_IDS env map. Only used when the metadata tier
//      is missing or unknown.
//   3. Neither yields a tier -> the caller answers 400 with the
//      price id in the log, never a minted key for the wrong pack.
//
// Price IDs live in the STRIPE_PRICE_IDS env var (JSON:
// {"price_...": "starter", ...}), never in code — the fallback
// map below is empty by design, same as the Paddle webhook.
// Subscription prices (issue #33) may map to an object instead:
// {"price_...": {"tier": "pro", "period": "month"}} — both shapes
// are accepted everywhere (resolvePrice below). One-time prices
// keep the plain string shape.
const PRICE_TO_TIER_FALLBACK = {};

/** Seats for a tier: Studio is the 5-seat pack, the rest are 1. */
export function tierSeats(tier) {
  return tier === "studio" || tier === "bundle" ? 5 : 1;
}

function priceMap(env) {
  try {
    return { ...PRICE_TO_TIER_FALLBACK, ...JSON.parse(env.STRIPE_PRICE_IDS || "{}") };
  } catch {
    return { ...PRICE_TO_TIER_FALLBACK };
  }
}

/** Normalise a tier value from Stripe metadata or the price map. */
export function normalizeTier(value) {
  const t = String(value || "").toLowerCase().trim();
  if (t === "starter" || t === "pro" || t === "studio") return t;
  if (t === "bundle") return "studio";
  if (t === "topup" || t === "top-up" || t === "top_up" || t === "text") return "topup";
  return null;
}

/** Normalise a billing period: Stripe intervals and our own
 * month|year (subscriptions.billing_period). Null when unknown. */
export function normalizePeriod(value) {
  const p = String(value || "").toLowerCase().trim();
  if (p === "month" || p === "monthly") return "month";
  if (p === "year" || p === "annual" || p === "annually" || p === "yearly") return "year";
  return null;
}

/** Resolve a price id through STRIPE_PRICE_IDS. The value may be
 * a tier string ("pro" — one-time prices) or {tier, period}
 * (subscription prices). Returns {tier, period} or null. */
export function resolvePrice(priceId, env) {
  if (!priceId) return null;
  const raw = priceMap(env)[priceId];
  if (raw && typeof raw === "object") {
    const tier = normalizeTier(raw.tier);
    return tier ? { tier, period: normalizePeriod(raw.period) } : null;
  }
  const tier = normalizeTier(raw);
  return tier ? { tier, period: null } : null;
}

async function fetchLineItems(sessionId, secret) {
  const res = await fetch(
    `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}/line_items?limit=5`,
    { headers: { Authorization: "Basic " + btoa(secret + ":") } },
  );
  if (!res.ok) throw new Error(`Stripe line_items ${res.status}`);
  const body = await res.json().catch(() => ({}));
  return Array.isArray(body?.data) ? body.data : [];
}

/** Tier (+ billing period for subscriptions) for a Checkout
 * Session: metadata first, line items second. period is null for
 * one-time purchases. */
export async function resolveTier(session, env) {
  const metaTier = normalizeTier(session?.metadata?.tier);
  if (metaTier) {
    return {
      tier: metaTier, priceId: null, source: "session.metadata.tier",
      period: normalizePeriod(session?.metadata?.billing_period || session?.metadata?.period),
    };
  }
  const secret = env.STRIPE_SECRET_KEY || "";
  if (!secret) {
    return { tier: null, priceId: null, source: null, error: "cannot determine tier: no session.metadata.tier and no STRIPE_SECRET_KEY to fetch line items" };
  }
  let items;
  try {
    items = await fetchLineItems(session.id, secret);
  } catch (e) {
    return { tier: null, priceId: null, source: null, error: `could not fetch line items from Stripe: ${e?.message || e}` };
  }
  const priceId = items?.[0]?.price?.id || null;
  if (!priceId) return { tier: null, priceId: null, source: null, error: "cannot determine tier: line items returned no price id" };
  const mapped = resolvePrice(priceId, env);
  if (!mapped) return { tier: null, priceId, source: "line_items", error: `unmapped price_id: ${priceId} — set STRIPE_PRICE_IDS` };
  return {
    tier: mapped.tier, priceId, source: "line_items",
    period: mapped.period || normalizePeriod(items?.[0]?.price?.recurring?.interval),
  };
}
