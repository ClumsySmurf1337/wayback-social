/* JSONL + HTML exports (feature-gap audit 2026-12-15 §3.1).
 * Pricing sells Pro/Studio/Bundle "CSV + JSON + JSONL + HTML
 * export", but JSONL/HTML only existed inside the Studio evidence
 * pack. This adds Download JSONL / Download HTML next to the
 * existing CSV/JSON buttons on the main search (index.html) and
 * the batch/diff tools (research.html), gated by caps.exports —
 * the same caps the CSV/JSON buttons already check. Records use
 * the exact shapes the existing JSON downloads emit; the HTML
 * export is a standalone escaped table (no upstream archive is
 * named — snapshot links are the own-domain viewer links the
 * JSON export already carries). No build step; pure builders are
 * exported for Node tests. */
"use strict";

function escExportHtml(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function recordsJsonl(records) {
  return (records || []).map(function (r) { return JSON.stringify(r); }).join("\n") +
    ((records || []).length ? "\n" : "");
}
function recordsHtml(records, title) {
  records = records || [];
  var cols = [];
  records.forEach(function (r) {
    Object.keys(r || {}).forEach(function (k) { if (cols.indexOf(k) < 0) cols.push(k); });
  });
  var head = cols.map(function (c) { return "<th scope=\"col\">" + escExportHtml(c) + "</th>"; }).join("");
  var rows = records.map(function (r) {
    return "<tr>" + cols.map(function (c) {
      var v = r[c] == null ? "" : String(r[c]);
      var cell = /^https?:\/\//.test(v)
        ? "<a href=\"" + escExportHtml(v) + "\">" + escExportHtml(v) + "</a>"
        : escExportHtml(v);
      return "<td>" + cell + "</td>";
    }).join("") + "</tr>";
  }).join("\n");
  return "<!DOCTYPE html><html><head><meta charset=\"utf-8\">" +
    "<title>" + escExportHtml(title || "ArchiveCheck export") + "</title>" +
    "<style>body{font-family:system-ui,sans-serif;margin:2em}table{border-collapse:collapse}" +
    "th,td{border:1px solid #ccc;padding:4px 8px;vertical-align:top;text-align:left}" +
    "th{background:#eee}td{word-break:break-all}</style></head><body>" +
    "<h1>" + escExportHtml(title || "ArchiveCheck export") + "</h1>" +
    "<p>" + records.length + " archived capture(s), exported by ArchiveCheck. " +
    "Source: ArchiveCheck index. A capture proves the post existed on the archived " +
    "date — not who wrote it, why it was deleted, or intent.</p>" +
    "<table><thead><tr>" + head + "</tr></thead><tbody>" + rows + "</tbody></table>" +
    "</body></html>";
}
function exportFormatAllowed(caps, fmt) {
  return !!(caps && Array.isArray(caps.exports) && caps.exports.indexOf(fmt) >= 0);
}

/* --- Browser wiring (needs console.js/batch.js globals) ---------- */
function gatedExport(fmt, filename, build) {
  var caps = null;
  try { caps = currentCaps(); } catch (e) { caps = null; }
  if (!exportFormatAllowed(caps, fmt)) {
    showDlg(fmt.toUpperCase() + " export needs Pro",
      "Your tier does not include " + fmt.toUpperCase() +
      " export. Pro ($19 launch) adds JSONL + HTML — see Pricing in the menu.");
    return;
  }
  var records = build();
  if (!records.length) return;
  if (fmt === "jsonl") download(filename + ".jsonl", recordsJsonl(records), "application/x-ndjson");
  else download(filename + ".html", recordsHtml(records, "ArchiveCheck export"), "text/html");
}
function mainSearchRecords() {
  return lastRows.map(function (r, i) {
    return { network: rowNet(i), identifier: lastId || $("handle").value,
      archived_timestamp: r[1], original_post_url: r[2],
      archived_post_url: archiveLink(rowSource(i), r[1], r[2], r[7]),
      archived_statuscode: r[4], archived_mimetype: r[3], source: "ArchiveCheck index" };
  });
}
function batchRecords() {
  var rows = WS_OSINT.rows, nets = WS_OSINT.nets;
  return rows.map(function (r, i) {
    return { network: nets[i] || "", archived_timestamp: r[1], original_post_url: r[2],
      archived_post_url: ownSnapshot("1", r[1], r[2]),
      archived_statuscode: r[4], archived_mimetype: r[3] };
  });
}
function initExportsUi() {
  var wire = function (id, fmt, filename, build) {
    var el = document.getElementById(id);
    if (el) el.addEventListener("click", function () { gatedExport(fmt, filename, build); });
  };
  wire("jsonl", "jsonl", "archivecheck-captures", mainSearchRecords);
  wire("html-export", "html", "archivecheck-captures", mainSearchRecords);
  wire("batch-jsonl", "jsonl", "archivecheck-batch", batchRecords);
  wire("batch-html", "html", "archivecheck-batch", batchRecords);
  wire("diff-jsonl", "jsonl", "archivecheck-diff", function () { return WS_OSINT.diffRows || []; });
  wire("diff-html", "html", "archivecheck-diff", function () { return WS_OSINT.diffRows || []; });
}
if (typeof document !== "undefined") initExportsUi();
if (typeof module !== "undefined" && module.exports) {
  module.exports = { escExportHtml: escExportHtml, recordsJsonl: recordsJsonl,
    recordsHtml: recordsHtml, exportFormatAllowed: exportFormatAllowed };
}
