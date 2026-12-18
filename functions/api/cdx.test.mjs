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
    return { status: 200, body: "[]", json: async () => [["urlkey","timestamp","original","mimetype","statuscode","digest","length"],["x","20260101000000","https://x.com/a","text/html","200","D","1"]],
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
  assert.match(calls[0], /[?&]limit=-10(&|$)/, calls[0]);
  await call("https://example.com/api/cdx?url=x");
  assert.match(calls[1], /[?&]limit=-10(&|$)/, calls[1]);
});

test("pro key raises the clamp; licence_key never forwarded", async () => {
  const calls = stubFetch();
  const { status } = await call(
    "https://example.com/api/cdx?url=x&limit=100000&licence_key=" + dp1("pro"),
    { LICENCE_SECRET: SECRET });
  assert.equal(status, 200);
  assert.ok(calls[0].includes("limit=-2500"), calls[0]);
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

const HEADER = ["urlkey","timestamp","original","mimetype","statuscode","digest","length"];
const ROW = ["com,twitter)/jack/status/20","20250101000000","https://twitter.com/jack/status/20","text/html","200","ABC","1"];
const jsonRes = (data, status=200, headers={}) => new Response(JSON.stringify(data),
  { status, headers: { "content-type": "application/json", ...headers } });
const FAST = { CDX_RETRY_BASE_MS: "1" };
const J = "https://example.com/api/cdx?url=twitter.com/jack/status/*&output=json&limit=10";

test("empty JSON retried once with wider limit, rows win, sliced to limit", async () => {
  const calls = stubFetch((url, opts) =>
    calls.length < 2 ? jsonRes([HEADER]) : jsonRes([HEADER, ROW, ROW, ROW]));
  const { status, res, text } = await call(J, FAST);
  assert.equal(status, 200);
  assert.equal(calls.length, 2);
  assert.match(calls[1], /limit=-50/);
  assert.match(calls[1], /_retry=2/);
  assert.equal(JSON.parse(text).length, 4); // header + 3 (under limit 10)
  assert.equal(res.headers.get("x-cdx-rows"), "3");
  assert.equal(res.headers.get("x-cdx-attempts"), "2");
  assert.match(res.headers.get("cache-control"), /max-age=300/);
});

test("established empty is honest 200 and never cached", async () => {
  const calls = stubFetch(() => jsonRes([HEADER]));
  const { status, res } = await call(J, FAST);
  assert.equal(status, 200);
  assert.equal(calls.length, 2);
  assert.equal(res.headers.get("x-cdx-rows"), "0");
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("429 then rows: retried, not shown as empty", async () => {
  const calls = stubFetch(() =>
    calls.length < 2 ? jsonRes({ error: "slow down" }, 429, { "retry-after": "0" })
                     : jsonRes([HEADER, ROW]));
  const { status, res } = await call(J, FAST);
  assert.equal(status, 200);
  assert.equal(calls.length, 2);
  assert.equal(res.headers.get("x-cdx-rows"), "1");
});

test("persistent 503 / malformed JSON: honest 502 no-store, never empty", async () => {
  let calls = stubFetch(() => jsonRes({}, 503));
  let r = await call(J, FAST);
  assert.equal(r.status, 502);
  assert.equal(calls.length, 3);
  assert.equal(r.res.headers.get("cache-control"), "no-store");
  calls = stubFetch(() => new Response("<html>blocked</html>", { status: 200 }));
  r = await call(J, FAST);
  assert.equal(r.status, 502);
  assert.equal(calls.length, 3);
});

test("non-empty answer stored in edge cache; hit skips upstream", async () => {
  const store = new Map();
  globalThis.caches = { default: {
    match: async (k) => store.get(k.url) || undefined,
    put: async (k, v) => { store.set(k.url, v); },
  }};
  try {
    const calls = stubFetch(() => jsonRes([HEADER, ROW]));
    const first = await call(J, FAST);
    assert.equal(first.res.headers.get("x-cdx-cache"), "miss");
    assert.equal(store.size, 1);
    const second = await call(J, FAST);
    assert.equal(second.res.headers.get("x-cdx-cache"), "hit");
    assert.equal(second.res.headers.get("x-cdx-rows"), "1");
    assert.equal(calls.length, 1);
    // Empty answers are not stored.
    store.clear();
    stubFetch(() => jsonRes([HEADER]));
    await call(J, FAST);
    assert.equal(store.size, 0);
  } finally { delete globalThis.caches; }
});

test("credentialed answer is no-store + Vary, never public-cached", async () => {
  stubFetch(() => jsonRes([HEADER, ROW]));
  const anon = await call(J, FAST);
  assert.match(anon.res.headers.get("cache-control"), /public/);
  const cred = await call(J, FAST, { Authorization: "Bearer bogus" });
  assert.equal(cred.res.headers.get("cache-control"), "no-store");
  assert.match(cred.res.headers.get("vary") || "", /Authorization/);
  assert.match(cred.res.headers.get("vary") || "", /x-broad-session/);
});

test("Free search mode clamps a paid request and varies cache by mode", async () => {
  const calls = stubFetch();
  const result = await call("https://example.com/api/cdx?url=x&limit=100000",
    { LICENCE_SECRET: SECRET },
    { "x-licence-key": dp1("pro"), "x-archivecheck-search-mode": "free" });
  assert.equal(result.status, 200);
  assert.match(calls[0], /[?&]limit=-10(&|$)/);
  assert.match(result.res.headers.get("vary"), /x-archivecheck-search-mode/i);
  assert.match(result.res.headers.get("cache-control"), /no-store/);
});
