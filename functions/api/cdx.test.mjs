/* Node test for functions/api/cdx.js — fetch stubbed, no network.
 *
 * Run:  node functions/api/cdx.test.mjs
 * Exit 0 = limit clamped to the tier cap server-side (anonymous 10),
 * licence_key consumed never forwarded, CORS reflects our hosts
 * only, upstream failure answers honestly (502/504, never fake rows).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { onRequest } from "./cdx.js";

const SECRET = "test-secret";
function dp1(tier) {
  const r = "ABCDEFGHIJKLMNOP";
  const c = createHmac("sha256", SECRET)
    .update("DP1:" + tier.toUpperCase() + ":" + r).digest("hex").slice(0, 8);
  return "DP1-" + tier.toUpperCase() + "-" + r + "-" + c;
}

function stubFetch(impl) {
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push(String(url));
    if (impl) return impl(url, opts);
    return { status: 200, body: "[]",
      headers: new Headers({ "content-type": "application/json" }) };
  };
  return calls;
}

async function call(url, env, headers) {
  const res = await onRequest({
    request: new Request(url, { headers: headers || {} }), env: env || {} });
  return { status: res.status, res, text: await res.text() };
}

test("anonymous limit clamps to 10, absent limit defaults to cap", async () => {
  const calls = stubFetch();
  await call("https://example.com/api/cdx?url=x&limit=100000");
  assert.match(calls[0], /[?&]limit=10(&|$)/, calls[0]);
  await call("https://example.com/api/cdx?url=x");
  assert.match(calls[1], /[?&]limit=10(&|$)/, calls[1]);
});

test("pro key raises the clamp; licence_key never forwarded", async () => {
  const calls = stubFetch();
  const { status } = await call(
    "https://example.com/api/cdx?url=x&limit=100000&licence_key=" + dp1("pro"),
    { LICENCE_SECRET: SECRET });
  assert.equal(status, 200);
  assert.ok(calls[0].includes("limit=2500"), calls[0]);
  assert.ok(!calls[0].includes("licence_key"), calls[0]);
  assert.ok(!calls[0].includes("DP1-"), calls[0]);
});

test("bad limit and missing url are honest 400s", async () => {
  stubFetch();
  assert.equal((await call("https://example.com/api/cdx?url=x&limit=abc")).status, 400);
  assert.equal((await call("https://example.com/api/cdx?url=x&limit=-5")).status, 400);
  assert.equal((await call("https://example.com/api/cdx")).status, 400);
});

test("CORS reflects our hosts only, never *", async () => {
  stubFetch();
  const ours = await call("https://example.com/api/cdx?url=x", {},
    { Origin: "https://app.deletedproof.northforgelabs.dev" });
  assert.equal(ours.res.headers.get("Access-Control-Allow-Origin"),
    "https://app.deletedproof.northforgelabs.dev");
  const theirs = await call("https://example.com/api/cdx?url=x", {},
    { Origin: "https://evil.example.com" });
  assert.equal(theirs.res.headers.get("Access-Control-Allow-Origin"), null);
});

test("upstream abort answers 504, fetch throw answers 502", async () => {
  stubFetch(() => { const e = new Error("aborted"); e.name = "AbortError"; throw e; });
  assert.equal((await call("https://example.com/api/cdx?url=x")).status, 504);
  stubFetch(() => { throw new Error("connection reset"); });
  assert.equal((await call("https://example.com/api/cdx?url=x")).status, 502);
});
