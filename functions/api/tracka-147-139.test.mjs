// Track A backend: #147 snapshot partial/truncation honesty +
// #139 demo licence secret / dead checkout surface (server side).
// Run: node --test functions/api/tracka-147-139.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { onRequest as snapshot, readCapped, MAX_BYTES } from "./snapshot.js";
import { verifyLicenceKey, isPublicDemoSecret } from "../_lib/verify-key.js";
import { onRequest as paddle } from "./paddle-webhook.js";
import { onRequest as config } from "./config.js";

const SNAP_URL = "https://archivecheck.example/api/snapshot?s=1&ts=20250101000000&u=" +
  encodeURIComponent("https://twitter.com/jack/status/20");

async function withFetch(impl, fn) {
  const orig = globalThis.fetch;
  globalThis.fetch = impl;
  try { return await fn(); } finally { globalThis.fetch = orig; }
}
const snapReq = () => new Request(SNAP_URL);

test("#147 complete HTML: no partial banner, complete header, cacheable", async () => {
  await withFetch(async () => new Response(
    "<html><body><p>whole post</p></body></html>",
    { headers: { "content-type": "text/html" } }), async () => {
    const res = await snapshot({ request: snapReq(), env: {} });
    const body = await res.text();
    assert.equal(res.status, 200);
    assert.match(body, /whole post/);
    assert.doesNotMatch(body, /Partial capture/);
    assert.equal(res.headers.get("x-archivecheck-snapshot-complete"), "true");
    assert.match(res.headers.get("cache-control"), /public/);
  });
});

test("#147 oversize HTML: partial banner, truncated, no-store", async () => {
  const big = "<html><body><p>" + "x".repeat(MAX_BYTES + 5000) + "</p></body></html>";
  await withFetch(async () => new Response(big,
    { headers: { "content-type": "text/html" } }), async () => {
    const res = await snapshot({ request: snapReq(), env: {} });
    const body = await res.text();
    assert.equal(res.status, 200);
    assert.match(body, /Partial capture — incomplete/);
    assert.match(body, /Do not treat/);
    assert.equal(res.headers.get("x-archivecheck-snapshot-complete"), "false");
    assert.equal(res.headers.get("x-archivecheck-snapshot-partial"), "true");
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.ok(body.length < big.length, "body actually truncated");
  });
});

test("#147 short body vs Content-Length: incomplete, not complete", async () => {
  const capped = await readCapped(new Response("short", {
    headers: { "content-type": "text/plain", "content-length": "9999" } }), 1024);
  assert.equal(capped.incomplete, true);
  assert.equal(capped.truncated, false);
  const exact = await readCapped(new Response("12345", {
    headers: { "content-length": "5" } }), 5);
  assert.equal(exact.incomplete, false);
  const over = await readCapped(new Response("123456"), 5);
  assert.equal(over.truncated, true);
  assert.equal(over.bytes.byteLength, 5);
});

test("#147 oversize text/json: partial notice prepended", async () => {
  const big = "y".repeat(MAX_BYTES + 10);
  await withFetch(async () => new Response(big,
    { headers: { "content-type": "text/plain" } }), async () => {
    const res = await snapshot({ request: snapReq(), env: {} });
    const body = await res.text();
    assert.match(body, /^ArchiveCheck — Partial capture/);
    assert.equal(res.headers.get("cache-control"), "no-store");
  });
});

test("#147 oversize image: honest 502, no silently broken image", async () => {
  const big = new Uint8Array(MAX_BYTES + 10);
  await withFetch(async () => new Response(big,
    { headers: { "content-type": "image/png" } }), async () => {
    const res = await snapshot({ request: snapReq(), env: {} });
    assert.equal(res.status, 502);
    assert.match(await res.text(), /incomplete/);
  });
});

function mintDp1(tier, secret) {
  const random = "ABCDEFGHIJKLMNOP";
  const sig = createHmac("sha256", secret)
    .update(`DP1:${tier.toUpperCase()}:${random}`).digest("hex").slice(0, 8);
  return `DP1-${tier.toUpperCase()}-${random}-${sig}`;
}

test("#139 demo-secret DP1 key unlocks nothing server-side", async () => {
  const demoKey = mintDp1("studio", "deletedproof-demo-secret");
  // Even if Pages env is mis-set to the public demo secret:
  const misSet = await verifyLicenceKey(demoKey,
    { LICENCE_SECRET: "deletedproof-demo-secret" });
  assert.equal(misSet.valid, false);
  assert.equal(misSet.status, 503);
  // And with a real secret the demo key simply does not verify:
  const real = await verifyLicenceKey(demoKey,
    { LICENCE_SECRET: "a-real-private-secret-value" });
  assert.equal(real.valid, false);
  assert.equal(isPublicDemoSecret("deletedproof-demo-secret"), true);
  assert.equal(isPublicDemoSecret("a-real-private-secret-value"), false);
  // A key minted with the real secret still verifies (no breakage):
  const good = await verifyLicenceKey(
    mintDp1("pro", "a-real-private-secret-value"),
    { LICENCE_SECRET: "a-real-private-secret-value" });
  assert.deepEqual([good.valid, good.tier], [true, "pro"]);
});

test("#139 Paddle dead checkout: 410 by default, mints nothing", async () => {
  for (const env of [{}, { PADDLE_WEBHOOK_SECRET: "x" },
                     { PADDLE_CHECKOUT_ENABLED: "0" }]) {
    const res = await paddle({ request: new Request(
      "https://archivecheck.example/api/paddle-webhook",
      { method: "POST", body: "{}" }), env });
    assert.equal(res.status, 410);
    assert.match(await res.text(), /not available/);
  }
});

test("#139 /api/config exposes no demo secret or checkout surface", async () => {
  const res = await config({ request: new Request(
    "https://archivecheck.example/api/config"),
    env: { LICENCE_SECRET: "deletedproof-demo-secret",
           PADDLE_WEBHOOK_SECRET: "x" } });
  const body = await res.text();
  assert.doesNotMatch(body, /demo|licence|paddle|gumroad|checkout/i);
});
