// Admin-only $0 live proof session (Stripe no-cost orders).
// Creates a single-use 100%-off coupon (1h, max 1 redemption,
// product-restricted when product id known) and a Checkout
// Session with discount pre-applied. Total $0 => Stripe collects
// no payment method, fires checkout.session.completed with
// payment_status=no_payment_required and no PaymentIntent.
// Coupon is never customer-facing (no promotion code), session
// URL is returned only to the authenticated admin caller.
async function stripePost(env, path, params) {
  const secret = env.STRIPE_SECRET_KEY || env.STRIPE_SECRET_KEY_SANDBOX || "";
  if (!secret) throw new Error("STRIPE_SECRET_KEY not configured");
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: {
      Authorization: "Basic " + btoa(secret + ":"),
      "content-type": "application/x-www-form-urlencoded",
      "Stripe-Version": "2024-06-20",
    },
    body: new URLSearchParams(params).toString(),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Stripe ${path} ${res.status}: ${body?.error?.message || "error"}`);
  return body;
}

export async function createProofSession(env, { email, clerkUserId, priceId, productId, now = Math.floor(Date.now() / 1000) }) {
  const price = priceId || env.STRIPE_SAMPLE_PRICE_ID;
  if (!/^price_[A-Za-z0-9]+$/.test(price || "")) throw new Error("price_id required (Sample price)");
  const couponParams = {
    percent_off: "100", duration: "once", max_redemptions: "1",
    redeem_by: String(now + 3600), name: "ArchiveCheck internal proof",
    "metadata[product]": "archivecheck", "metadata[proof]": "true",
  };
  const product = productId || env.STRIPE_SAMPLE_PRODUCT_ID;
  if (/^prod_[A-Za-z0-9]+$/.test(product || "")) couponParams["applies_to[products][0]"] = product;
  const coupon = await stripePost(env, "coupons", couponParams);
  const base = (env.APP_URL || "https://archivecheck.northforgelabs.dev").replace("app.deletedproof.northforgelabs.dev","deletedproof.northforgelabs.dev").replace(/\/$/, "");
  const params = {
    mode: "payment",
    "line_items[0][price]": price, "line_items[0][quantity]": "1",
    "discounts[0][coupon]": coupon.id,
    customer_email: email,
    success_url: `${base}/dashboard?checkout=proof`,
    cancel_url: `${base}/pricing`,
    expires_at: String(now + 3600),
    "metadata[kind]": "sample", "metadata[tier]": "starter",
    "metadata[product]": "archivecheck", "metadata[proof]": "true",
  };
  if (clerkUserId) {
    params.client_reference_id = clerkUserId;
    params["metadata[clerk_user_id]"] = clerkUserId;
  }
  const session = await stripePost(env, "checkout/sessions", params);
  return { ok: true, checkout_url: session.url, session_id: session.id,
    amount_total: session.amount_total, livemode: session.livemode,
    expires_at: session.expires_at };
}
