// Own-domain snapshot viewer: upstream selection, SSRF guard,
// HTML rewriting (no upstream link/name survives).
import { upstreamFor, rewriteHtml } from "./snapshot.js";
let fails = 0;
const eq = (name, got, want) => {
  if (got !== want) { fails++; console.log("FAIL", name, got, "!=", want); }
};
eq("code1", upstreamFor("1", "20250521000654", "https://twitter.com/prlyjulz/status/1924980181913030882"),
  "https://web.archive.org/web/20250521000654/https://twitter.com/prlyjulz/status/1924980181913030882");
eq("code2", upstreamFor("2", "20230101120000", "https://twitter.com/jack/status/1"),
  "https://arquivo.pt/wayback/20230101120000/https://twitter.com/jack/status/1");
eq("code3 id", upstreamFor("3", "", "https://twitter.com/jack/status/20", "AJzyo"),
  "https://ghostarchive.org/archive/AJzyo");
eq("code4", upstreamFor("4", "20261106154953", "https://example.com/", "CC-MAIN-2026-47"),
  "https://index.commoncrawl.org/CC-MAIN-2026-47-index?url=https%3A%2F%2Fexample.com%2F&output=json");
eq("code5 allow", upstreamFor("5", "20081103142857", "https://twitter.com/jack/status/20",
  "https://archive.md/20081103142857/http://twitter.com/jack/status/20"),
  "https://archive.md/20081103142857/http://twitter.com/jack/status/20");
eq("code5 ssrf blocked", upstreamFor("5", "20200101000000", "https://x.com/a",
  "https://169.254.169.254/latest/meta-data"), null);
eq("bad code", upstreamFor("9", "20200101000000", "https://x.com/a"), null);
eq("bad ts", upstreamFor("1", "abc", "https://x.com/a"), null);
eq("bad url", upstreamFor("1", "20200101000000", "javascript:alert(1)"), null);
const html = rewriteHtml(
  '<a href="https://web.archive.org/web/20250521000654/https://twitter.com/prlyjulz/status/1924980181913030882">x</a>' +
  '<a href="https://arquivo.pt/wayback/20230101120000/https://twitter.com/jack/status/1">y</a>' +
  '<a href="https://ghostarchive.org/archive/AJzyo">z</a><p>Wayback Machine Arquivo.pt Ghostarchive Common Crawl web.archive.org</p>');
eq("no upstream host", /web\.archive\.org|arquivo\.pt|ghostarchive\.org|commoncrawl\.org/.test(html), false);
eq("no upstream name", /Wayback Machine|Arquivo|Ghostarchive|Common Crawl/.test(html), false);
eq("rewritten own link", html.includes("/api/snapshot?s=1&ts=20250521000654"), true);
console.log(fails ? `snapshot.test: ${fails} FAILED` : "snapshot.test: all passed");
process.exitCode = fails ? 1 : 0;
