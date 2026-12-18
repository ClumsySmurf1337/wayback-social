// Stripe subscription webhook + entitlement tests (issue #33).
// Run: node --test functions/api/stripe-webhook-subscriptions.test.mjs
// Shared harness: stripe-webhook-harness.mjs. No network, no real
// Stripe/Resend/D1 — signed payloads against the stub D1.
import test from "node:test";
import assert from "node:assert/strict";

import { resolvePrice, normalizePeriod } from "../_lib/stripe-tier.js";
import {
  effectiveTier, graceUntil, mapStripeStatus, maxTier,
  reportsAllowance, subscriptionEntitlement,
} from "../_lib/subscription.js";
import {
  makeStubDB, makeEnv, installFetchStub, postWebhook, seedLicence,
} from "./stripe-webhook-harness.mjs";

const NOW = Math.floor(Date.now() / 1000);
const DAY = 86400;
const SUB_PRICES = {
  price_sub_pro_month: { tier: "pro", period: "month" },
  price_sub_studio_year: { tier: "studio", period: "year" },
  price_sub_starter_month: "starter", // string shape still works
};

function setup(opts = {}) {
  const db = makeStubDB(opts);
  const fetchCalls = [];
  installFetchStub(fetchCalls);
  const env = makeEnv(db, fetchCalls, {
    STRIPE_PRICE_IDS: JSON.stringify({
      ...JSON.parse(makeEnv(db, []).STRIPE_PRICE_IDS), ...SUB_PRICES,
    }),
  });
  return { db, env, fetchCalls };
}

function subCheckoutEvent(eventId, overrides = {}) {
  return {
    id: eventId, type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_sub_1", mode: "subscription", payment_status: "paid",
        customer: "cus_test123", subscription: "sub_test123",
        customer_details: { email: "buyer@example.com" }, payment_status: "paid",
        metadata: { tier: "pro", billing_period: "month", clerk_user_id: "user_abc123" },
        ...overrides,
      },
    },
  };
}

function subscriptionEvent(eventId, type, overrides = {}) {
  return {
    id: eventId, type,
    data: {
      object: {
        id: "sub_test123", customer: "cus_test123", status: "active",
        cancel_at_period_end: false, current_period_end: NOW + 30 * DAY,
        metadata: { tier: "pro", billing_period: "month" },
        items: { data: [{ price: { id: "price_sub_pro_month", recurring: { interval: "month" } } }] },
        ...overrides,
      },
    },
  };
}

function invoiceEvent(eventId, type, overrides = {}) {
  return {
    id: eventId, type,
    data: {
      object: {
        id: "in_test123", customer: "cus_test123",
        customer_email: "buyer@example.com",
        subscription: "sub_test123", billing_reason: "subscription_cycle",
        lines: {
          data: [{
            price: { id: "price_sub_pro_month" },
            period: { start: NOW, end: NOW + 30 * DAY },
          }],
        },
        ...overrides,
      },
    },
  };
}

// --- pure entitlement -------------------------------------------------------

test("subscriptionEntitlement matrix", () => {
  const base = { tier: "pro", current_period_end: NOW + DAY, grace_until: null };
  assert.equal(subscriptionEntitlement({ ...base, status: "active" }, NOW), "pro");
  assert.equal(subscriptionEntitlement({ ...base, status: "canceled" }, NOW), "pro");
  assert.equal(subscriptionEntitlement(
    { ...base, status: "canceled", current_period_end: NOW - 1 }, NOW), null);
  assert.equal(subscriptionEntitlement(
    { ...base, status: "past_due", current_period_end: NOW - DAY, grace_until: NOW + DAY }, NOW), "pro");
  assert.equal(subscriptionEntitlement(
    { ...base, status: "past_due", current_period_end: NOW - DAY, grace_until: NOW - 1 }, NOW), null);
  assert.equal(subscriptionEntitlement({ ...base, status: "unpaid" }, NOW), null);
  assert.equal(subscriptionEntitlement({ ...base, status: "incomplete" }, NOW), null);
  assert.equal(subscriptionEntitlement(null, NOW), null);
});

test("graceUntil: 7 days from first failure, never extended", () => {
  assert.equal(graceUntil(null, NOW), NOW + 7 * DAY);
  assert.equal(graceUntil(NOW + 3 * DAY, NOW), NOW + 3 * DAY);
});

test("mapStripeStatus + maxTier", () => {
  assert.equal(mapStripeStatus("trialing"), "active");
  assert.equal(mapStripeStatus("incomplete_expired"), "canceled");
  assert.equal(mapStripeStatus("paused"), "past_due");
  assert.equal(mapStripeStatus("whatever"), "incomplete");
  assert.equal(maxTier("pro", "starter"), "pro");
  assert.equal(maxTier("free", "studio"), "studio");
  assert.equal(maxTier(null, undefined), "free");
});

test("reportsAllowance: Studio 10/month, lazy calendar roll", () => {
  const start = Math.floor(Date.UTC(2026, 0, 15) / 1000);
  const row = { tier: "studio", reports_used_period: 7, reports_period_start: start };
  const sameMonth = Math.floor(Date.UTC(2026, 1, 10) / 1000);
  assert.deepEqual(reportsAllowance(row, sameMonth),
    { included: 10, used: 7, remaining: 3, periodStart: start });
  const nextMonth = Math.floor(Date.UTC(2026, 1, 16) / 1000);
  const rolled = reportsAllowance(row, nextMonth);
  assert.equal(rolled.used, 0);
  assert.equal(rolled.remaining, 10);
  assert.equal(rolled.periodStart, Math.floor(Date.UTC(2026, 1, 15) / 1000));
  assert.equal(reportsAllowance({ tier: "pro" }, NOW).included, 0);
});

test("resolvePrice accepts string and {tier, period} shapes", () => {
  const env = { STRIPE_PRICE_IDS: JSON.stringify(SUB_PRICES) };
  assert.deepEqual(resolvePrice("price_sub_pro_month", env), { tier: "pro", period: "month" });
  assert.deepEqual(resolvePrice("price_sub_starter_month", env), { tier: "starter", period: null });
  assert.equal(resolvePrice("price_nope", env), null);
  assert.equal(normalizePeriod("annual"), "year");
  assert.equal(normalizePeriod("week"), null);
});

// --- effectiveTier ----------------------------------------------------------

function seedSub(db, row) {
  db.subscriptions.set(row.stripe_subscription_id, {
    id: 1, clerk_user_id: "user_abc123", email: "buyer@example.com",
    stripe_customer_id: "cus_test123", stripe_price_id: "price_sub_pro_month",
    tier: "pro", billing_period: "month", status: "active",
    current_period_end: NOW + 30 * DAY, cancel_at_period_end: 0,
    grace_until: null, reports_used_period: 0, reports_period_start: null,
    created_at: NOW, updated_at: NOW, ...row,
  });
}

test("effectiveTier: sub vs licence, higher wins", async () => {
  const { db } = setup();
  seedSub(db, { stripe_subscription_id: "sub_1" });
  let r = await effectiveTier(db, { clerkUserId: "user_abc123", licenceTier: "starter", now: NOW });
  assert.equal(r.tier, "pro"); assert.equal(r.source, "subscription");
  r = await effectiveTier(db, { clerkUserId: "user_abc123", licenceTier: "studio", now: NOW });
  assert.equal(r.tier, "studio"); assert.equal(r.source, "licence");
  r = await effectiveTier(db, { clerkUserId: "user_other", licenceTier: "free", now: NOW });
  assert.equal(r.tier, "free"); assert.equal(r.source, "free");
});

test("effectiveTier: canceled-not-ended, ended, past_due grace, guest email", async () => {
  const { db } = setup();
  seedSub(db, { stripe_subscription_id: "sub_1", status: "canceled" });
  let r = await effectiveTier(db, { clerkUserId: "user_abc123", now: NOW });
  assert.equal(r.tier, "pro");
  r = await effectiveTier(db, { clerkUserId: "user_abc123", now: NOW + 31 * DAY });
  assert.equal(r.tier, "free");

  const { db: db2 } = setup();
  seedSub(db2, {
    stripe_subscription_id: "sub_2", clerk_user_id: null,
    status: "past_due", current_period_end: NOW - DAY, grace_until: NOW + 6 * DAY,
  });
  r = await effectiveTier(db2, { email: "buyer@example.com", now: NOW });
  assert.equal(r.tier, "pro"); // unclaimed row matched by email, in grace
  r = await effectiveTier(db2, { email: "buyer@example.com", now: NOW + 7 * DAY });
  assert.equal(r.tier, "free"); // grace over
});

test("effectiveTier: missing subscriptions table degrades to licence", async () => {
  const { db } = setup({ subscriptionsTable: false });
  const r = await effectiveTier(db, { clerkUserId: "user_abc123", licenceTier: "pro", now: NOW });
  assert.equal(r.tier, "pro"); assert.equal(r.source, "licence");
});

// --- webhook events ---------------------------------------------------------

test("subscription checkout (signed-in): row + user link, no licence minted", async () => {
  const { db, env } = setup();
  const { status, body } = await postWebhook(env, subCheckoutEvent("evt_sub_1"));
  assert.equal(status, 200);
  assert.equal(body.subscription, true);
  assert.equal(body.tier, "pro");
  assert.equal(body.linked, true);
  assert.equal(db.licences.size, 0);
  const row = db.subscriptions.get("sub_test123");
  assert.equal(row.clerk_user_id, "user_abc123");
  assert.equal(row.status, "active");
  // users.tier is the LICENCE tier — a subscription must not write
  // its tier there or a lapsed sub would keep paid caps (tier.js
  // reads users.tier as owned tier). Entitlement is the sub row.
  assert.equal(db.usersByClerk.get("user_abc123").tier, "free");
});

test("subscription checkout (guest via client_reference_id absent): email claim row", async () => {
  const { db, env } = setup();
  const event = subCheckoutEvent("evt_sub_2", {
    metadata: { tier: "starter", billing_period: "month" },
  });
  const { status, body } = await postWebhook(env, event);
  assert.equal(status, 200);
  assert.equal(body.claimed, false);
  const row = db.subscriptions.get("sub_test123");
  assert.equal(row.clerk_user_id, null);
  assert.equal(row.email, "buyer@example.com");
  assert.equal(row.tier, "starter");
});

test("subscription checkout: client_reference_id alone never links (URL-editable)", async () => {
  const { db, env } = setup();
  const event = subCheckoutEvent("evt_sub_3", {
    metadata: { tier: "pro", billing_period: "month" },
    client_reference_id: "user_ref456",
  });
  const { body } = await postWebhook(env, event);
  // Track A 2026-12-17: anyone can put another account's id in a
  // Payment Link URL. The row stays unclaimed; the buyer claims
  // by checkout email on sign-in instead.
  assert.notEqual(body.clerk_user_id, "user_ref456");
  assert.equal(db.subscriptions.get("sub_test123").clerk_user_id, null);
  assert.equal(db.subscriptions.get("sub_test123").email, "buyer@example.com");
});

test("subscription.updated/deleted: cancel at period end keeps tier, then ends", async () => {
  const { db, env } = setup();
  await postWebhook(env, subCheckoutEvent("evt_sub_4"));
  let r = await postWebhook(env, subscriptionEvent(
    "evt_sub_5", "customer.subscription.updated", { cancel_at_period_end: true }));
  assert.equal(r.status, 200);
  assert.equal(db.subscriptions.get("sub_test123").cancel_at_period_end, 1);
  // email/clerk survive events that carry neither
  assert.equal(db.subscriptions.get("sub_test123").email, "buyer@example.com");
  r = await postWebhook(env, subscriptionEvent(
    "evt_sub_6", "customer.subscription.deleted", { status: "canceled" }));
  assert.equal(r.body.status, "canceled");
  const eff = await effectiveTier(db, { clerkUserId: "user_abc123", now: NOW });
  assert.equal(eff.tier, "pro"); // paid period not over
});

test("invoice.payment_succeeded: activates, grants monthly credits once", async () => {
  const { db, env } = setup();
  await postWebhook(env, subCheckoutEvent("evt_inv_1"));
  let r = await postWebhook(env, invoiceEvent("evt_inv_2", "invoice.payment_succeeded"));
  assert.equal(r.status, 200);
  assert.equal(r.body.credits_granted, 1000); // pro fetch_text cap
  assert.equal(r.body.grant_duplicate, false);
  // Redelivery under a NEW event id, same invoice: no double grant.
  r = await postWebhook(env, invoiceEvent("evt_inv_3", "invoice.payment_succeeded"));
  assert.equal(r.body.grant_duplicate, true);
  const grants = db.credits.filter((c) => c.kind === "grant");
  assert.equal(grants.length, 1);
  assert.equal(grants[0].clerk_user_id, "user_abc123");
  // Proration invoice: no grant.
  r = await postWebhook(env, invoiceEvent("evt_inv_4", "invoice.payment_succeeded",
    { id: "in_proration", billing_reason: "subscription_update" }));
  assert.equal(r.body.credits_granted, 0);
});

test("invoice first (no row yet): creates row from price map, annual grants 12x", async () => {
  const { db, env } = setup();
  const event = invoiceEvent("evt_inv_5", "invoice.payment_succeeded", {
    id: "in_annual", subscription: "sub_annual", billing_reason: "subscription_create",
    lines: {
      data: [{
        price: { id: "price_sub_studio_year" },
        period: { start: NOW, end: NOW + 365 * DAY },
      }],
    },
  });
  const r = await postWebhook(env, event);
  assert.equal(r.status, 200);
  assert.equal(r.body.tier, "studio");
  assert.equal(r.body.credits_granted, 120000); // 10,000 x 12
  const row = db.subscriptions.get("sub_annual");
  assert.equal(row.billing_period, "year");
  assert.equal(row.reports_period_start, NOW); // reports month anchored
});

test("invoice.payment_failed: past_due + grace, retries do not extend", async () => {
  const { db, env } = setup();
  await postWebhook(env, subCheckoutEvent("evt_fail_1"));
  let r = await postWebhook(env, invoiceEvent("evt_fail_2", "invoice.payment_failed"));
  assert.equal(r.body.status, "past_due");
  const grace = r.body.grace_until;
  assert.ok(grace > NOW + 6 * DAY && grace <= NOW + 7 * DAY + 5);
  r = await postWebhook(env, invoiceEvent("evt_fail_3", "invoice.payment_failed",
    { id: "in_retry" }));
  assert.equal(r.body.grace_until, grace);
  // Success clears grace and reactivates.
  r = await postWebhook(env, invoiceEvent("evt_fail_4", "invoice.payment_succeeded",
    { id: "in_recovered" }));
  assert.equal(r.body.status, "active");
  assert.equal(db.subscriptions.get("sub_test123").grace_until, null);
});

test("charge.dispute.created: licence revoked, subscription canceled now", async () => {
  const { db, env } = setup();
  await postWebhook(env, subCheckoutEvent("evt_disp_1"));
  seedLicence(db, { keyHash: "hash1", tier: "pro", email: "buyer@example.com" });
  const lic = db.licences.get("hash1");
  lic.paymentIntent = "pi_test123";
  const event = {
    id: "evt_disp_2", type: "charge.dispute.created",
    data: { object: { id: "dp_test123", charge: "ch_test123", payment_intent: "pi_test123" } },
  };
  const r = await postWebhook(env, event);
  assert.equal(r.status, 200);
  assert.equal(r.body.revoked, 1);
  assert.equal(r.body.subscriptions_canceled, 1);
  assert.equal(lic.status, "revoked");
  const eff = await effectiveTier(db, { clerkUserId: "user_abc123", now: NOW + 60 });
  assert.equal(eff.tier, "free"); // entitlement ended immediately
});

test("missing subscriptions table: subscription checkout is 500 (Stripe retries)", async () => {
  const { env } = setup({ subscriptionsTable: false });
  const r = await postWebhook(env, subCheckoutEvent("evt_missing_1"));
  assert.equal(r.status, 500);
  assert.match(r.body.error, /0006/);
});

test("one-time checkout with clerk id zero-paste links the licence", async () => {
  const { db, env } = setup();
  const event = {
    id: "evt_once_1", type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_once_1", mode: "payment", customer: "cus_test123",
        payment_intent: "pi_once_1",
        customer_details: { email: "buyer@example.com" }, payment_status: "paid",
        metadata: { tier: "pro", clerk_user_id: "user_abc123" },
      },
    },
  };
  const r = await postWebhook(env, event);
  assert.equal(r.status, 200);
  assert.equal(r.body.linked, true);
  const user = db.usersByClerk.get("user_abc123");
  assert.equal(user.tier, "pro");
  assert.ok(user.licence_key_hash);
});
