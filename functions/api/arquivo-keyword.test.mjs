/* #115: keyword search date range goes upstream + pages past the
 * first maxItems page, so in-range matches beyond page 1 are found
 * instead of reading as 0. Run: node --test functions/api/arquivo-keyword.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { onRequest, keywordPageSize } from "./arquivo.js";
import { createHmac } from "node:crypto";
const TEST_SECRET = "test-secret-for-arquivo-keyword";
function dp1(tier) {
  const r = "ABCDEFGHIJKLMNOP";
  const c = createHmac("sha256", TEST_SECRET)
    .update("DP1:" + tier.toUpperCase() + ":" + r).digest("hex").slice(0, 8);
  return "DP1-" + tier.toUpperCase() + "-" + r + "-" + c;
}
const ENV = { LICENCE_SECRET: TEST_SECRET };
const item = (url, ts) => ({ originalURL: url, tstamp: ts,
  mimeType: "text/html", status: "200", digest: "D" });

test("keywordPageSize widens past limit, caps at 500", () => {
  assert.equal(keywordPageSize(10), 50);
  assert.equal(keywordPageSize(250), 250);
  assert.equal(keywordPageSize(2500), 500);
});

test("keyword: from/to upstream (to=end-of-day), pages until limit", async () => {
  const urls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    const u = new URL(String(url));
    const offset = Number(u.searchParams.get("offset") || 0);
    // Page 1: 50 items, none match handle+range. Page 2: the match.
    const items = offset === 0
      ? Array.from({ length: 50 }, (_, i) =>
          item("https://example.com/other/" + i, "20200101000000"))
      : [item("https://twitter.com/jack/status/42", "20200601000000")];
    return new Response(JSON.stringify({ response_items: items }),
      { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const req = new Request(
      "https://app.example/api/arquivo?mode=keyword&q=hello&handle=jack" +
      "&limit=10&from=20200101&to=20201231&licence_key=" + dp1("pro"));
    const res = await onRequest({ request: req, env: ENV });
    assert.equal(res.status, 200);
    const rows = await res.json();
    assert.equal(rows.length, 2); // header + the page-2 match
    assert.equal(rows[1][2], "https://twitter.com/jack/status/42");
    assert.equal(urls.length, 2);
    const first = new URL(urls[0]);
    assert.equal(first.searchParams.get("from"), "20200101");
    assert.equal(first.searchParams.get("to"), "20201231235959");
    assert.equal(new URL(urls[1]).searchParams.get("offset"), "50");
  } finally { globalThis.fetch = origFetch; }
});
