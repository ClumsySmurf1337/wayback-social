import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { onRequest } from "./stripe-webhook.js";

const liveSecret = "whsec_fixture_live";
const previewSecret = "whsec_fixture_preview";

function signed(event, secret) {
  const raw = JSON.stringify(event);
  const time = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", secret).update(time + "." + raw).digest("hex");
  return new Request("https://example.test/api/stripe-webhook", {
    method: "POST", body: raw,
    headers: { "Stripe-Signature": "t=" + time + ",v1=" + signature },
  });
}

function event(type, object, livemode = false) {
  return { id: "evt_fixture", type, livemode, data: { object } };
}
const check = (fixture, secret, env = {}) => onRequest({
  request: signed(fixture, secret),
  env: { STRIPE_WEBHOOK_SECRET: liveSecret, STRIPE_WEBHOOK_SECRET_SANDBOX: previewSecret, ...env },
});

test("authenticated explicitly foreign checkout and lifecycle events are ignored before D1", async () => {
  const other = { product: "work-and-why", tier: "starter" };
  for (const [type, object] of [
    ["checkout.session.completed", { metadata: other }],
    ["customer.subscription.created", { metadata: other }],
    ["invoice.payment_succeeded", { parent: { subscription_details: { metadata: other } } }],
    ["charge.refunded", { metadata: other }],
  ]) {
    const result = await check(event(type, object), previewSecret);
    assert.equal(result.status, 200);
    assert.equal((await result.json()).ignored, "different_product");
  }
});

test("foreign invoice line metadata is ignored even when invoice metadata is absent", async () => {
  const fixture = event("invoice.payment_failed",
    { lines: { data: [{ metadata: { product: "work-and-why", tier: "starter" } }] } });
  const result = await check(fixture, previewSecret);
  assert.equal(result.status, 200);
  assert.equal((await result.json()).ignored, "different_product");
});

test("a valid signing secret cannot cross Stripe modes", async () => {
  const preview = await check(event("checkout.session.completed", {}), liveSecret);
  const live = await check(event("checkout.session.completed", {}, true), previewSecret);
  assert.equal(preview.status, 400);
  assert.equal(live.status, 400);
});

test("unsigned or wrong-signature foreign events are not acknowledged", async () => {
  const fixture = event("checkout.session.completed", { metadata: { product: "work-and-why" } });
  assert.equal((await check(fixture, "whsec_wrong")).status, 400);
});

test("valid DeletedProof and legacy untagged events still reach the existing receipt lookup", async () => {
  const DB = { prepare(sql) {
    assert.match(sql, /SELECT event_id FROM webhook_events/);
    return { bind: () => ({ first: async () => ({event_id:"evt_fixture"}) }) };
  }};
  for (const metadata of [{ product: "archivecheck", tier: "starter" }, undefined]) {
    const result = await check(event("checkout.session.completed", { metadata }), previewSecret, {DB});
    assert.equal(result.status, 200);
    assert.equal((await result.json()).duplicate, true);
  }
});
