// POST /api/billing-portal — open a Stripe Billing Portal session
// for the buyer behind a licence key.
//
// WHY: the portal is billing self-service (receipts, card updates)
// — it does NOT authenticate. The caller proves ownership with
// their licence key (DP2/DP1, same shared verifier as
// link-licence.js); the endpoint looks up the Stripe customer id
// linked to that licence in D1 and opens a portal session for
// them. The session URL is returned; the dashboard opens it in a
// new tab / full redirect. Portal sessions expire 5 minutes after
// creation if unused (1 hour after first activity) and cannot be
// iframed.
//
// TEST MODE ONLY by default: STRIPE_SECRET_KEY must be the
// test-mode secret key (sk_test_...). The endpoint REFUSES a live
// key (sk_live_...) unless STRIPE_PORTAL_LIVE_OK=1 is set — the
// explicit switch for live-keys day (issue #33), flipped only
// once the live portal configuration has subscription cancel /
// plan-change ON and John gives the go-ahead (sales-tax answer
// included, docs/stripe-vs-clerk.md §5). Never paste a live
// secret into a Pages env var for this endpoint until then.
//
// The Stripe customer link: migrations/0004 adds
// licences.stripe_customer_id, written by the Stripe webhook when
// a purchase creates a customer (future work — see
// docs/stripe-vs-clerk.md §5). No customer ids are ever invented:
// a licence with no linked customer gets an honest 404, not a
// fake link. If the column does not exist yet (migration 0004 not
// applied), the lookup fails with a clear 503 "apply migration
// 0004" instead of crashing.
//
// The licence status is deliberately NOT checked here: the portal
// shows the buyer their own Stripe billing history, and a
// refunded buyer still has receipts to see. Blocking them from
// their own billing record would be wrong.
//
// Env: STRIPE_SECRET_KEY (test only unless STRIPE_PORTAL_LIVE_OK=1),
// STRIPE_PORTAL_CONFIGURATION (optional — the portal config id for
// the key's mode; unset means Stripe uses the account default for
// that mode). D1 binding: DB (wayback-social-licences).
//
// Subscription customers (issue #33): cancel / plan-change live
// in the Stripe portal configuration, not here — this endpoint
// only opens the session. The customer id comes from the licence
// row, or from the buyer's subscription row (same email) when the
// licence predates the mapping. A subscription-only buyer has no
// licence key; their portal entry is the signed-in dashboard
// (Clerk session) — that route is the accounts track, this one
// stays key-authenticated.
//
// Return URL: the portal config's default_return_url, passed
// explicitly per session so a session always lands back on the
// dashboard even if the config default changes. This constant
// moved with the canonical decision (b, 2026-11-27): canonicals now live on deletedproof.northforgelabs.dev —
// see docs/stripe-vs-clerk.md §5.
import { keyHash } from "../_lib/dp2.js";
import { verifyLicenceKey } from "../_lib/verify-key.js";
import { checkRateLimit } from "../_lib/rate-limit.js";
import { verifyClerkSession, bearerToken } from "../_lib/clerk-session.js";

const STRIPE_API = "https://api.stripe.com/v1/billing_portal/sessions";
// Test-mode portal configuration (created 2026-11-27, verified live
// via the Stripe API read-back): bpc_1UgEQNGnFHTsoY17wW8AIubt,
// active + default, invoice history + payment methods + customer
// update (email, name) on, subscription cancel off (one-time packs).
const TEST_PORTAL_CONFIGURATION = "bpc_1UgEQNGnFHTsoY17wW8AIubt";
const RETURN_URL = "https://deletedproof.northforgelabs.dev/dashboard.html";
const BRAND_HOSTS = new Set(["archivecheck.northforgelabs.dev",
  "deletedproof.northforgelabs.dev", "handlehistory.northforgelabs.dev",
  "posttrace.northforgelabs.dev", "pastproof.northforgelabs.dev"]);
// Return to the brand host the buyer came from (allowlisted only,
// never a caller-supplied URL), so brand/session context survives.
function returnUrlFor(request) {
  try {
    const host = new URL(request.url).hostname.toLowerCase();
    if (BRAND_HOSTS.has(host)) return `https://${host}/dashboard.html`;
  } catch (e) {}
  return RETURN_URL;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export async function onRequest(context) {
  const { request, env } = context;
  const limited = await checkRateLimit(env, request,
    { tier: "free", source: "anonymous" }, undefined, "auth");
  if (limited) return json({ error: limited.body.error }, 429);
  try {
    if (request.method !== "POST") return json({ error: "POST only" }, 405);
    if (!env.DB) {
      return json({ error: "D1 database not configured yet (DB binding) — see docs/stripe-vs-clerk.md §5" }, 503);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "invalid JSON" }, 400);
    }
    const key = (body && body.key ? String(body.key) : "").trim();
    // Account-first: signed-in dashboard sends Clerk Bearer, no key.
    const token = bearerToken(request);
    let account = null;
    if (token) {
      try { account = await verifyClerkSession(env, token); }
      catch (e) { return json({ error: "sign-in session invalid — sign in again" }, 401); }
    }
    if (!key && !account) return json({ error: "sign in first" }, 401);
    // The key is the credential here (proof of ownership), so an
    // invalid key is 401 — unlike link-licence/evidence-usage,
    // where the key is a value being checked (400).
    if (key && !account) {
      const check = await verifyLicenceKey(key, env);
      if (!check.valid) {
        if (check.unconfigured) {
          return json({ error: check.reason + " — see docs/stripe-vs-clerk.md" }, 503);
        }
        return json({ error: "Invalid key: " + check.reason }, 401);
      }
    }
    const secret = env.STRIPE_SECRET_KEY || "";
    if (!secret) {
      return json({ error: "Stripe secret key not configured (STRIPE_SECRET_KEY env var) — test-mode key only; see docs/stripe-vs-clerk.md §5" }, 503);
    }
    const live = secret.startsWith("sk_live_") || secret.startsWith("rk_live_");
    if (live && env.STRIPE_PORTAL_LIVE_OK !== "1") {
      return json({ error: "live Stripe keys are refused by this endpoint until STRIPE_PORTAL_LIVE_OK=1 is set on live-keys day (live portal config with subscription cancel/plan-change, webhook mapping, sales-tax answer — see docs/stripe-vs-clerk.md §5)" }, 503);
    }
    let row;
    try {
      row = account
        ? await env.DB.prepare(
            `SELECT stripe_customer_id, email FROM subscriptions
             WHERE (clerk_user_id = ?
                    OR (clerk_user_id IS NULL AND ? IS NOT NULL
                        AND lower(email) = lower(?)))
               AND stripe_customer_id IS NOT NULL
             ORDER BY updated_at DESC LIMIT 1`
          ).bind(account.userId, account.email || null, account.email || null).first()
          || await env.DB.prepare(
            `SELECT l.tier, l.status, l.email, l.stripe_customer_id
             FROM licences l JOIN users u ON u.licence_key_hash = l.key_hash
             WHERE u.clerk_user_id = ? LIMIT 1`
          ).bind(account.userId).first()
        : await env.DB.prepare(
            "SELECT tier, status, email, stripe_customer_id FROM licences WHERE key_hash = ?"
          ).bind(await keyHash(key)).first();
    } catch (e) {
      // Migration 0004 not applied yet: the column does not exist.
      // Say so plainly instead of a bare 500.
      if (e && /no such column/i.test(e.message || "")) {
        return json({ error: "licences.stripe_customer_id column missing — apply migrations/0004_stripe_customer.sql (wrangler d1 execute wayback-social-licences --file migrations/0004_stripe_customer.sql)" }, 503);
      }
      throw e;
    }
    if (!row) {
      return json({ error: "no billing record on this account yet — buy a plan first, then manage billing here" }, 404);
    }
    let customerId = row.stripe_customer_id || null;
    if (!customerId && row.email) {
      // Subscription customer: the licence predates the customer
      // mapping, but the buyer's subscription row (migration 0006)
      // carries the Stripe customer id under the same email.
      try {
        const sub = await env.DB.prepare(
          `SELECT stripe_customer_id FROM subscriptions
           WHERE lower(email) = lower(?) AND stripe_customer_id IS NOT NULL
           ORDER BY updated_at DESC LIMIT 1`
        ).bind(row.email).first();
        customerId = (sub && sub.stripe_customer_id) || null;
      } catch (e) {
        if (!/no such table/i.test(e?.message || "")) throw e;
      }
    }
    if (!customerId) {
      return json({ error: "no Stripe customer is linked to this account yet", tier: row.tier, status: row.status }, 404);
    }
    const params = new URLSearchParams({
      customer: customerId,
      return_url: returnUrlFor(request),
    });
    // The hardcoded fallback config is TEST-mode only — never send
    // it with a live key (Stripe would reject the session).
    const configuration = env.STRIPE_PORTAL_CONFIGURATION
      || (live ? null : TEST_PORTAL_CONFIGURATION);
    if (configuration) params.set("configuration", configuration);
    let sessionRes;
    try {
      sessionRes = await fetch(STRIPE_API, {
        method: "POST",
        headers: {
          Authorization: "Basic " + btoa(secret + ":"),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
      });
    } catch (e) {
      return json({ error: "could not reach Stripe — try again" }, 502);
    }
    const session = await sessionRes.json().catch(() => ({}));
    if (!sessionRes.ok) {
      const msg = (session && session.error && session.error.message) ||
        ("Stripe answered HTTP " + sessionRes.status);
      return json({ error: "Stripe error: " + msg }, sessionRes.status);
    }
    if (!session.url) {
      return json({ error: "Stripe answered without a portal URL — try again" }, 502);
    }
    return json({
      portal_url: session.url,
      return_url: returnUrlFor(request),
      note: "Portal sessions expire 5 minutes after creation if unused (1 hour after first activity) — open the URL promptly, in a new tab or a full redirect (not an iframe).",
    });
  } catch (e) {
    return json({ error: "billing-portal failed: " + (e && e.message ? e.message : String(e)) }, 500);
  }
}
