/* #153-157: operators, registry vetting, upstream mapping, honesty. */
import test from "node:test";
import assert from "node:assert/strict";
import { parseKeywordQuery } from "../_lib/keyword-query.js";
import { SOURCE_REGISTRY, vettingPasses, isSourceEnabled, enabledSources } from "../_lib/source-registry.js";
import { onRequest } from "./arquivo.js";
import { createHmac } from "node:crypto";
const SECRET = "test-secret-for-unit-tests-only";
const dp1 = (tier) => { const r = "ABCDEFGHIJKLMNOP";
  return "DP1-" + tier.toUpperCase() + "-" + r + "-" +
    createHmac("sha256", SECRET).update("DP1:" + tier.toUpperCase() + ":" + r).digest("hex").slice(0, 8); };
const ENV = { LICENCE_SECRET: SECRET };

test("parse: phrase/exclude/site/language/type + diacritics/non-Latin", () => {
  const p = parseKeywordQuery('"São Paulo" -spam site:*.wikipedia.org language:pt type:html');
  assert.equal(p.q, '"São Paulo" -spam'); assert.equal(p.language, "pt");
  assert.deepEqual(p.sites, ["*.wikipedia.org"]); assert.equal(p.type, "html");
  assert.match(p.scope, /Portuguese/);
  assert.equal(parseKeywordQuery("Москва language:ru").language, "ru");
  assert.equal(parseKeywordQuery("hola", { language: "es", site: "x.com,example.com" }).sites.length, 2);
});
test("parse: rejects bad language/site/type/quote/filters-only/private", () => {
  for (const q of ["x language:xx", "x site:localhost", "x site:127.0.0.1",
    "x site:foo", "x type:exe", '"open', "site:x.com", "x site:a.com site:b.com site:c.com site:d.com site:e.com site:f.com"])
    assert.ok(parseKeywordQuery(q).error, q);
  assert.ok(parseKeywordQuery("x language:es", { language: "fr" }).error);
});
test("registry: only passing sources enabled; rejected stay out; kill switch", () => {
  for (const s of SOURCE_REGISTRY) if (s.enabled) assert.ok(vettingPasses(s), s.id);
  assert.equal(isSourceEnabled({}, "archive_today"), false);
  assert.equal(isSourceEnabled({}, "people_search"), false);
  assert.equal(isSourceEnabled({ SOURCE_FULLTEXT_ENABLED: "false" }, "fulltext"), false);
  assert.ok(enabledSources({}, "keyword").map((s) => s.id).includes("fulltext"));
});
test("endpoint: operators map upstream, snippet kept, state/scope headers", async () => {
  const urls = []; const orig = globalThis.fetch;
  globalThis.fetch = async (url) => { urls.push(String(url));
    return new Response(JSON.stringify({ response_items: [
      { originalURL: "https://es.wikipedia.org/wiki/Madrid", tstamp: "20200101000000",
        mimeType: "text/html", status: "200", digest: "D",
        snippet: "<b>Madrid</b> capital", title: "Madrid", language: "es" }] }),
      { status: 200, headers: { "content-type": "application/json" } }); };
  try {
    const req = new Request("https://app.example/api/arquivo?mode=keyword&limit=10&licence_key=" + dp1("pro") +
      "&q=" + encodeURIComponent('"Madrid" -spam site:*.wikipedia.org language:es type:html'));
    const res = await onRequest({ request: req, env: ENV });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-archivecheck-source-state"), "answered");
    assert.match(res.headers.get("x-archivecheck-scope"), /Spanish/);
    const u = new URL(urls[0]);
    assert.equal(u.searchParams.get("q"), '"Madrid" -spam');
    assert.equal(u.searchParams.get("language"), "es");
    assert.equal(u.searchParams.get("siteSearch"), "*.wikipedia.org");
    assert.equal(u.searchParams.get("type"), "html");
    const rows = await res.json();
    assert.equal(rows[1][8], "Madrid capital"); assert.equal(rows[1][10], "es");
  } finally { globalThis.fetch = orig; }
});
test("endpoint: invalid operator 400 before fetch; free tier still gated", async () => {
  const orig = globalThis.fetch; let called = 0;
  globalThis.fetch = async () => { called++; throw new Error("no"); };
  try {
    const bad = await onRequest({ request: new Request(
      "https://app.example/api/arquivo?mode=keyword&q=" + encodeURIComponent("x site:localhost") +
      "&licence_key=" + dp1("pro")), env: ENV });
    assert.equal(bad.status, 400); assert.equal(called, 0);
    const free = await onRequest({ request: new Request(
      "https://app.example/api/arquivo?mode=keyword&q=hola%20language:es&licence_key=" + dp1("free")), env: ENV });
    assert.equal(free.status, 403); assert.equal(called, 0);
  } finally { globalThis.fetch = orig; }
});
