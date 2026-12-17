/* §3.1 JSONL/HTML exports: builders + tier gate + wiring presence. */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { recordsJsonl, recordsHtml, exportFormatAllowed } = require("./exports-ui.js");

let n = 0;
const recs = [
  { network: "x", archived_timestamp: "20200101000000",
    original_post_url: "https://x.com/a/status/1",
    archived_post_url: "https://example.test/api/snapshot?s=1&ts=20200101000000&u=x" },
  { network: "x", archived_timestamp: "20210101000000",
    original_post_url: "https://x.com/a/status/<script>alert(1)</script>" },
];
// JSONL: one JSON object per line, trailing newline, round-trips.
const jsonl = recordsJsonl(recs);
assert.strictEqual(jsonl.trim().split("\n").length, 2); n++;
assert.deepStrictEqual(JSON.parse(jsonl.split("\n")[0]), recs[0]); n++;
assert.strictEqual(recordsJsonl([]), ""); n++;
// HTML: standalone, escaped, links only http(s), count + source line.
const html = recordsHtml(recs, "ArchiveCheck export");
assert.ok(html.startsWith("<!DOCTYPE html>")); n++;
assert.ok(!html.includes("<script>alert")); n++;
assert.ok(html.includes("&lt;script&gt;")); n++;
assert.ok(html.includes("2 archived capture(s)")); n++;
assert.ok(html.includes("ArchiveCheck index")); n++;
assert.ok(!/web\.archive\.org|arquivo\.pt/.test(html)); n++;
// Gate mirrors licence.js caps: free/starter no, pro/studio yes.
assert.strictEqual(exportFormatAllowed({ exports: ["csv"] }, "jsonl"), false); n++;
assert.strictEqual(exportFormatAllowed({ exports: ["csv", "json"] }, "html"), false); n++;
assert.strictEqual(exportFormatAllowed({ exports: ["csv", "json", "jsonl", "html"] }, "jsonl"), true); n++;
assert.strictEqual(exportFormatAllowed(null, "jsonl"), false); n++;
// Wiring: buttons + script tag on both pages that sell the feature.
for (const [page, ids] of [["index.html", ["jsonl", "html-export"]],
                           ["research.html", ["batch-jsonl", "batch-html", "diff-jsonl", "diff-html"]]]) {
  const src = fs.readFileSync(path.join(__dirname, page), "utf8");
  for (const id of ids) { assert.ok(src.includes(`id="${id}"`), `${page} #${id}`); n++; }
  assert.ok(/exports-ui\.js\?v=\d{8}[a-z]/.test(src), `${page} loads exports-ui.js`); n++;
}
console.log(`exports-ui: ${n} checks passed`);
