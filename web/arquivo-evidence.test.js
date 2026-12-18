/* Node test — Arquivo.pt in citations + evidence packs (issue #8 follow-up).
 * Downstream consumers keep the source: citations link arquivo.pt
 * for Arquivo.pt rows (Wayback rows unchanged), and the evidence
 * pack manifest / report / README name both archives.
 * Fixtures + context live in web/arquivo-ctx.js (Track K);
 * this file keeps only its check() helpers + blocks.
 * Run:  node web/arquivo-evidence.test.js
 */
"use strict";
const C = require("./arquivo-ctx.js");
const { makeCtx, routeBoth, hangFetch, W_ROW1, A_ROW2, CDX_BODY, ARQ_BODY } = C;

let failures = 0;
let checks = 0;
function check(label, actual, expected) {
  checks += 1;
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures += 1;
  console.log((ok ? "PASS" : "FAIL") + "  " + label + "  ->  " + JSON.stringify(actual) +
    (ok ? "" : "  (expected " + JSON.stringify(expected) + ")"));
}
function checkHas(label, haystack, needle) {
  checks += 1;
  const ok = String(haystack).includes(needle);
  if (!ok) failures += 1;
  console.log((ok ? "PASS" : "FAIL") + "  " + label + "  ->  contains " + JSON.stringify(needle) +
    (ok ? "" : "  (in " + JSON.stringify(String(haystack).slice(0, 200)) + ")"));
}

async function main() {
  // --- citations: Arquivo.pt rows cite arquivo.pt ---------------------
  {
    const { recordsFromRows, buildCitationText } = require("./citations.js");
    const rows = [W_ROW1, A_ROW2];
    const recs = recordsFromRows(rows, ["x", "x"], ["wayback", "arquivo"]);
    check("citation record hides the source", recs.map((r) => r.source), ["ArchiveCheck index", "ArchiveCheck index"]);
    check("arquivo citation links arquivo.pt",
      recs[1].archived_post_url,
      "https://archivecheck.northforgelabs.dev/api/snapshot?s=2&ts=20230301120000&u=https%3A%2F%2Ftwitter.com%2Fjack%2Fstatus%2F3");
    check("wayback citation still links web.archive.org",
      recs[0].archived_post_url,
      "https://archivecheck.northforgelabs.dev/api/snapshot?s=1&ts=20230101120000&u=https%3A%2F%2Ftwitter.com%2Fjack%2Fstatus%2F1");
    checkHas("citation text names the ArchiveCheck index source",
      buildCitationText(recs, {}), "source: ArchiveCheck index");
    // No sources passed (diff rows, older callers): defaults Wayback.
    const legacy = recordsFromRows([W_ROW1], ["x"]);
    check("recordsFromRows without sources defaults to Wayback",
      legacy[0].source, "ArchiveCheck index");
  }

  // --- evidence pack: mixed sources named in the manifest ------------
  {
    const { buildEvidencePack } = require("./evidence-pack.js");
    const records = [
      { network: "x", identifier: "jack", post_id: "", archived_timestamp: "20230101120000",
        original_post_url: "https://twitter.com/jack/status/1",
        archived_post_url: "https://archivecheck.northforgelabs.dev/api/snapshot?s=1&ts=20230101120000&u=https%3A%2F%2Ftwitter.com%2Fjack%2Fstatus%2F1",
        source: "wayback", archived_statuscode: "200", archived_mimetype: "text/html",
        live_verdict: "", live_http_status: "", live_checked_at: "" },
      { network: "x", identifier: "jack", post_id: "", archived_timestamp: "20230301120000",
        original_post_url: "https://twitter.com/jack/status/3",
        archived_post_url: "https://archivecheck.northforgelabs.dev/api/snapshot?s=2&ts=20230301120000&u=https%3A%2F%2Ftwitter.com%2Fjack%2Fstatus%2F3",
        source: "arquivo", archived_statuscode: "200", archived_mimetype: "text/html",
        live_verdict: "", live_http_status: "", live_checked_at: "" },
    ];
    const pack = await buildEvidencePack(records, { network: "x", identifier: "jack" });
    check("mixed pack manifest names the ArchiveCheck index",
      pack.manifest.source, "ArchiveCheck index");
    check("mixed pack filename is a zip", pack.filename.endsWith(".zip"), true);
    // Minimal stored-ZIP reader (same shape as osint-tools.test.js):
    // walk local headers and pull out report.html + README.txt.
    const zip = new Uint8Array(await pack.blob.arrayBuffer());
    const files = {};
    let off = 0;
    while (off + 30 <= zip.length && zip[off] === 0x50 && zip[off + 1] === 0x4B && zip[off + 2] === 3 && zip[off + 3] === 4) {
      const csize = zip[off + 18] | (zip[off + 19] << 8) | (zip[off + 20] << 16) | (zip[off + 21] << 24);
      const nlen = zip[off + 26] | (zip[off + 27] << 8);
      const elen = zip[off + 28] | (zip[off + 29] << 8);
      const name = new TextDecoder().decode(zip.slice(off + 30, off + 30 + nlen));
      files[name] = zip.slice(off + 30 + nlen + elen, off + 30 + nlen + elen + csize);
      off += 30 + nlen + elen + csize;
    }
    const report = new TextDecoder().decode(files["report.html"]);
    const readme = new TextDecoder().decode(files["README.txt"]);
    check("mixed pack report hides source names", /Arquivo\.pt|Wayback Machine/.test(report), false);
    checkHas("mixed pack report names the ArchiveCheck index", report, "ArchiveCheck index");
    checkHas("mixed pack README names the ArchiveCheck index", readme, "ArchiveCheck index");
    const manifestInZip = JSON.parse(new TextDecoder().decode(files["manifest.json"]));
    check("mixed pack manifest in the zip names the ArchiveCheck index",
      manifestInZip.source, "ArchiveCheck index");
    // The pack CSV keeps its schema; the source rides on the URL host.
    const csv = new TextDecoder().decode(files["captures.csv"]);
    checkHas("mixed pack CSV has own-domain snapshot link", csv, "/api/snapshot?s=2");
    const jsonl = new TextDecoder().decode(files["captures.jsonl"]);
    checkHas("mixed pack JSONL hides per-record source", jsonl, "\"source\":\"ArchiveCheck index\"");
  }
  console.log(failures === 0
    ? `\narquivo-evidence.test.js: ${checks} checks passed`
    : `\narquivo-evidence.test.js: ${failures}/${checks} checks FAILED`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
