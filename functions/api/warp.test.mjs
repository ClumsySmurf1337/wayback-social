/* WARP adapter tests — stubbed fetch, no network.
 * Run: node functions/api/warp.test.mjs */
import test from "node:test";
import assert from "node:assert/strict";
import { onRequest, parseTimeMap } from "./warp.js";

const TM = [
  '<https://www.ndl.go.jp/>; rel="original"',
  '<https://warp.ndl.go.jp/collections/timemap/https://www.ndl.go.jp/>; rel="timemap"; type="application/link-format"',
  '<https://warp.ndl.go.jp/collections/20260101000000/https://www.ndl.go.jp/>; rel="memento"; datetime="Thu, 01 Jan 2026 00:00:00 GMT"',
  '<https://warp.ndl.go.jp/collections/20250601000000/https://www.ndl.go.jp/>; rel="first memento"; datetime="Sun, 01 Jun 2025 00:00:00 GMT"',
  '<https://warp.ndl.go.jp/collections/20260101000000/https://www.ndl.go.jp/>; rel="memento"; datetime="Thu, 01 Jan 2026 00:00:00 GMT"',
].join(",\n");
function stub(handler) { globalThis.fetch = async (url, opts) => handler(String(url)); }
async function call(q, env) {
  const res = await onRequest({ request: new Request("https://example.com/api/warp" + q), env: env || {} });
  const text = await res.text(); let body = null;
  try { body = JSON.parse(text); } catch (e) {}
  return { status: res.status, body, state: res.headers.get("x-archivecheck-source-state") };
}
test("parse: memento only, deduped, sorted, own snapshot path", () => {
  const rows = parseTimeMap(TM, "https://www.ndl.go.jp/", "", "");
  assert.equal(rows.length, 2);
  assert.equal(rows[0][1], "20250601000000");
  assert.ok(rows[0][7].startsWith("/api/snapshot?s=6"));
  assert.ok(!rows[0][7].startsWith("https://warp"));
});
test("proxy: answered rows + state header", async () => {
  stub(() => new Response(TM, { status: 200 }));
  const r = await call("?url=" + encodeURIComponent("https://www.ndl.go.jp/") + "&from=20190101");
  assert.equal(r.status, 200); assert.equal(r.state, "answered");
  assert.equal(r.body.length, 3); // header + 2 (free clamp may drop older in other envs)
});
test("proxy: 404 upstream = answered_empty, not error/zero-failure", async () => {
  stub(() => new Response("", { status: 404 }));
  const r = await call("?url=" + encodeURIComponent("https://nonexistent.example.jp/"));
  assert.equal(r.status, 200); assert.equal(r.state, "answered_empty");
  assert.equal(r.body.length, 1);
});
test("proxy: timeout/500 = didnt_answer, never empty", async () => {
  stub(() => { const e = new Error("t"); e.name = "TimeoutError"; throw e; });
  let r = await call("?url=" + encodeURIComponent("https://www.ndl.go.jp/"));
  assert.equal(r.status, 504); assert.equal(r.body.source_state, "didnt_answer");
  stub(() => new Response("", { status: 500 }));
  r = await call("?url=" + encodeURIComponent("https://www.ndl.go.jp/"));
  assert.equal(r.status, 502); assert.equal(r.body.source_state, "didnt_answer");
});
test("proxy: bad input 400; kill switch 503 didnt_answer", async () => {
  stub(() => new Response(TM, { status: 200 }));
  assert.equal((await call("")).status, 400);
  assert.equal((await call("?url=ftp://x")).status, 400);
  const r = await call("?url=" + encodeURIComponent("https://www.ndl.go.jp/"),
    { SOURCE_WARP_ENABLED: "false" });
  assert.equal(r.status, 503); assert.equal(r.body.source_state, "didnt_answer");
});
