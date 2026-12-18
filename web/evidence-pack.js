/* Evidence pack in the browser (issue #13 follow-up) — the osint.
 * evidence button, Studio-gated. Builds the same pack the package
 * builds (wayback_social/evidence.py), in the browser:
 * report.html, captures.csv/.json/.jsonl, manifest.json,
 * manifest.sha256, README.txt — same manifest fields, same
 * SHA-256-per-file layout, same ethics line. The ZIP is written
 * here (stored entries, no compression library — nothing vendored
 * to fetch); hashes come from WebCrypto, never faked: if
 * crypto.subtle is unavailable (non-secure context), the button
 * says so honestly instead of building an unverifiable pack.
 *
 * Gating (#118): the log happens BEFORE the pack is built, so a
 * blocked report never downloads. Signed-in accounts and stored
 * licence keys ALWAYS consume the server allowance
 * (POST /api/evidence-usage — account path covers pass, Studio
 * subscription month and linked one-time licence; key path covers
 * a stored key). Clearing localStorage therefore cannot reset the
 * 10-report allowance and local+server allowances never stack.
 * The local counter (web/evidence-usage.js) is only a display hint
 * now; with neither sign-in nor key there is no paid entitlement
 * to count, so the build is refused with a sign-in prompt.
 *
 * No build step. Browser + Node for the pure parts (CRC32, ZIP
 * structure, manifest shape) — module.exports guard at the bottom.
 * The WebCrypto hash is the only part that needs a browser (or
 * node:crypto.webcrypto in tests).
 */
"use strict";

var TOOL_VERSION = "1.5.0"; // keep in sync with wayback_social/evidence.py TOOL_VERSION
var PACK_FILES = ["report.html", "captures.csv", "captures.json",
  "captures.jsonl", "manifest.json", "manifest.sha256", "README.txt"];

// Node (tests) runs each file in its own module scope, so the
// zip-store.js globals aren't visible there — pull them in here.
// In the browser this block never runs; zip-store.js is loaded
// first and crc32 / zipStore resolve as globals.
if (typeof module !== "undefined" && module.exports) {
  var _zipStoreLib = require("./zip-store.js");
  var crc32 = _zipStoreLib.crc32;
  var zipStore = _zipStoreLib.zipStore;
}

// CRC32 + the stored-entry ZIP writer live in zip-store.js now
// (extracted so this file stays under the ~300-line ceiling; it is
// loaded before this file and exports crc32 / zipStore as globals).
/* --- SHA-256 (WebCrypto; never faked) --------------------------------- */
async function sha256Hex(bytes) {
  var subtle = (typeof crypto !== "undefined" && crypto.subtle) ||
    (typeof window !== "undefined" && window.crypto && window.crypto.subtle);
  if (!subtle) throw new Error("SHA-256 is unavailable in this browser context (crypto.subtle needs a secure origin) — the pack cannot be verified, so it was not built.");
  var digest = await subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map(function (b) {
    return ("0" + b.toString(16)).slice(-2);
  }).join("");
}

/* --- Pack contents (mirror wayback_social/evidence.py) --------------- */
// Which archives the records came from — never label an Arquivo.pt
// capture as Wayback (or vice versa). Missing source = Wayback.
function sourceLabel(records) {
  let a = false, w = false;
  (records || []).forEach(function (r) { if (r.source === "arquivo") a = true; else w = true; });
  return "ArchiveCheck index";
}
function escHtml(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function csvCell(v) { var s = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return "\"" + s.replace(/"/g, "\"\"") + "\""; }
function safeEvidenceHref(u) { return /^https?:\/\//i.test(String(u || "")) ? escHtml(u) : "#"; }
function recordsCsv(records) {
  const head = "network,identifier,post_id,archived_timestamp,original_post_url,archived_post_url,archived_statuscode,archived_mimetype,live_verdict,live_http_status,live_checked_at\n";
  return head + records.map(function (r) {
    return [r.network, r.identifier, r.post_id, r.archived_timestamp, r.original_post_url,
      r.archived_post_url, r.archived_statuscode, r.archived_mimetype,
      r.live_verdict || "", r.live_http_status || "", r.live_checked_at || ""].map(csvCell).join(",");
  }).join("\n") + "\n";
}
function reportHtml(records, meta, fileHashes) {
  const rows = records.map(function (r) {
    return "<tr><td><a href=\"" + safeEvidenceHref(r.original_post_url) + "\">" + escHtml(r.original_post_url) + "</a>" +
      (r.available_post_text ? "<br><em>" + escHtml(r.available_post_text) + "</em>" : "") + "</td>" +
      "<td><a href=\"" + safeEvidenceHref(r.archived_post_url) + "\">" + escHtml(r.archived_post_url) + "</a></td>" +
      "<td>" + escHtml(r.archived_timestamp) + "</td><td>" + escHtml(r.live_verdict || "not checked") + "</td></tr>";
  }).join("\n");
  const hashes = Object.keys(fileHashes).sort().map(function (n) {
    return "<li><code>" + escHtml(n) + "</code> — <code>" + escHtml(fileHashes[n]) + "</code></li>";
  }).join("");
  return "<!DOCTYPE html><html><head><meta charset=\"utf-8\">" +
    "<title>Evidence pack — " + escHtml(meta.identifier) + " (" + escHtml(meta.network) + ")</title>" +
    "<style>body{font-family:system-ui,sans-serif;margin:2em;max-width:1100px}" +
    "table{border-collapse:collapse;font-size:13px}th,td{border:1px solid #ccc;padding:4px 8px;vertical-align:top}" +
    "th{background:#eee}code{font-size:12px}</style></head><body>" +
    "<h1>Evidence pack — " + escHtml(meta.network) + " @" + escHtml(meta.identifier) + "</h1>" +
    "<p>" + records.length + " archived post(s), " + escHtml(meta.date_range) +
    ". Generated " + escHtml(meta.generated_at) + " by ArchiveCheck web " + escHtml(meta.tool_version) +
    ". Source: " + escHtml(sourceLabel(records)) + ".</p>" +
    "<p><strong>What this proves:</strong> that each post below existed and was archived on the date shown. " +
    "It does <em>not</em> prove who wrote it, why it was deleted, or intent. Live verdicts (live / deleted / unknown) " +
    "are best-effort: \"unknown\" means login-walled or errored, never \"deleted\". " +
    "Recovered post text is included where Fetch text recovered it before this pack was built.</p>" +
    "<table class='table table-hover align-middle'><thead><tr><th scope='col'>Post</th><th scope='col'>Archived snapshot</th><th scope='col'>Archived at</th><th scope='col'>Live</th></tr></thead>" +
    "<tbody>" + rows + "</tbody></table>" +
    "<h2>File hashes (SHA-256)</h2><ul>" + hashes + "</ul>" +
    "<p>Verify with <code>sha256sum -c manifest.sha256</code> (manifest.json holds the same hashes plus pack metadata).</p>" +
    "</body></html>";
}
function readmeTxt(meta) {
  return "ArchiveCheck — evidence pack\n" +
    "=============================================\n" +
    "Network: " + meta.network + "\nHandle: @" + meta.identifier + "\n" +
    "Date range: " + meta.date_range + "\nGenerated: " + meta.generated_at + "\n" +
    "Tool: ArchiveCheck web " + meta.tool_version + "\nSource: " + (meta.source_label || "ArchiveCheck index") + "\n\n" +
    "Contents: report.html (read this first), captures.csv, captures.json,\n" +
    "captures.jsonl, manifest.json (hashes + pack metadata),\n" +
    "manifest.sha256 (plain sha256sum checklist).\n\n" +
    "How to verify:\n  1. unzip the pack into a folder.\n" +
    "  2. cd into it and run:  sha256sum -c manifest.sha256\n" +
    "     (manifest.json lists the same hashes plus pack metadata;\n" +
    "     manifest.json and manifest.sha256 cannot hash themselves.)\n\n" +
    "What this proves: that each listed post existed and was archived on\n" +
    "the date shown. It does NOT prove who wrote it, why it was deleted,\n" +
    "or intent. Live verdicts are best-effort — \"unknown\" means the live\n" +
    "site was login-walled or errored, never \"deleted\".\n" +
    "Public archived posts only. No DMs, no private accounts.\n";
}

// Build the pack. Returns {blob, manifest, filename}. Throws when
// there are no records or SHA-256 is unavailable.
async function buildEvidencePack(records, meta) {
  // Source-hiding: packs never name/link an upstream archive,
  // even for legacy records built before the own-domain viewer.
  records = (records || []).map(function (r) {
    var out = Object.assign({}, r, { source: "ArchiveCheck index" });
    var m = /^https?:\/\/(?:web\.archive\.org\/web|arquivo\.pt\/wayback)\/(\d{4,14})\/(.+)$/.exec(out.archived_post_url || "");
    if (m) {
      var origin = (typeof location !== "undefined" && /^https?:$/.test(location.protocol))
        ? location.origin : "https://archivecheck.northforgelabs.dev";
      out.archived_post_url = origin + "/api/snapshot?s=" +
        (out.archived_post_url.includes("arquivo") ? "2" : "1") +
        "&ts=" + m[1] + "&u=" + encodeURIComponent(m[2]);
    }
    return out;
  });
  if (!records.length) throw new Error("No records on screen to pack — run a search or a deleted diff first.");
  meta = Object.assign({}, meta);
  meta.tool_version = TOOL_VERSION;
  meta.generated_at = new Date().toISOString().slice(0, 19) + "Z";
  const stamps = records.map(function (r) { return r.archived_timestamp; }).filter(Boolean).sort();
  meta.date_range = stamps.length ? stamps[0] + " – " + stamps[stamps.length - 1] : "";
  meta.network = meta.network || records[0].network || "";
  meta.identifier = meta.identifier || records[0].identifier || "";
  meta.source_label = sourceLabel(records);
  const enc = new TextEncoder();
  const contents = {
    "captures.csv": enc.encode(recordsCsv(records)),
    "captures.json": enc.encode(JSON.stringify(records, null, 2)),
    "captures.jsonl": enc.encode(records.map(function (r) { return JSON.stringify(r); }).join("\n") + "\n"),
    "README.txt": enc.encode(readmeTxt(meta)),
  };
  const fileHashes = {};
  for (const name of Object.keys(contents)) fileHashes[name] = await sha256Hex(contents[name]);
  contents["report.html"] = enc.encode(reportHtml(records, meta, fileHashes));
  fileHashes["report.html"] = await sha256Hex(contents["report.html"]);
  const manifest = {
    tool: "ArchiveCheck",
    tool_version: meta.tool_version,
    generated_at: meta.generated_at,
    network: meta.network,
    identifier: meta.identifier,
    date_range: meta.date_range,
    source: meta.source_label,
    counts: { records: records.length,
      deleted: records.filter(function (r) { return r.live_verdict === "deleted"; }).length,
      live: records.filter(function (r) { return r.live_verdict === "live"; }).length,
      unknown: records.filter(function (r) { return r.live_verdict === "unknown"; }).length },
    files: {},
    ethics: "Public archived posts only. Proves a post existed on the archived date — not who wrote it, why it was deleted, or intent.",
  };
  Object.keys(fileHashes).sort().forEach(function (n) { manifest.files[n] = { sha256: fileHashes[n] }; });
  manifest.files["manifest.json"] = { sha256: "self (see README.txt)" };
  manifest.files["manifest.sha256"] = { sha256: "self (see README.txt)" };
  contents["manifest.json"] = enc.encode(JSON.stringify(manifest, null, 2));
  fileHashes["manifest.json"] = await sha256Hex(contents["manifest.json"]);
  contents["manifest.sha256"] = enc.encode(Object.keys(fileHashes).sort().map(function (n) {
    return fileHashes[n] + "  " + n + "\n";
  }).join(""));
  const files = PACK_FILES.map(function (n) { return { name: n, data: contents[n] }; });
  const blob = new Blob([zipStore(files)], { type: "application/zip" });
  const stamp = meta.generated_at.replace(/[-:T]/g, "").slice(0, 14);
  const filename = "evidence_" + (meta.network || "pack") + "_" + (meta.identifier || "export") + "_" + stamp + ".zip";
  return { blob: blob, manifest: manifest, filename: filename };
}

/* --- Browser wiring --------------------------------------------------- */
function withFetchedText(records) {
  var map = (typeof window !== "undefined" && window.WS_REPLAY_TEXT) || {};
  return (records || []).map(function (r) {
    var text = map[r.original_post_url + "|" + r.archived_timestamp] ||
      map[r.original_post_url];
    return text ? Object.assign({}, r, { available_post_text: text }) : r;
  });
}
function currentRecords() {
  if (typeof window !== "undefined" && window.WS_OSINT && window.WS_OSINT.diffRows && window.WS_OSINT.diffRows.length) {
    return withFetchedText(window.WS_OSINT.diffRows.slice());
  }
  if (typeof window !== "undefined" && window.WS_CITATIONS) {
    const got = window.WS_CONSOLE ? window.WS_CONSOLE.getRows() : { rows: [], nets: [] };
    return withFetchedText(window.WS_CITATIONS.recordsFromRows(got.rows, got.nets, got.sources));
  }
  return [];
}
function licenceKey() {
  try { return localStorage.getItem("ws_licence") || ""; } catch (e) { return ""; }
}
// Server allowance consume (#118) via POST /api/evidence-usage.
// Signed in: account path (pass / Studio-sub month / linked
// one-time licence — one server count, no local stacking).
// Key only: licence path. Neither: refused (no entitlement).
// Fail-closed: any server/network refusal blocks the build —
// never fall back to the forgeable localStorage counter.
function evidenceRoute(hasToken, hasKey) {
  if (hasToken) return "account";
  if (hasKey) return "licence";
  return "none";
}
async function consumeServerReport() {
  const A = window.WS_AUTH;
  let token = null;
  try { token = A && A.getSessionToken ? await A.getSessionToken() : null; }
  catch (e) { token = null; }
  const key = licenceKey();
  const route = evidenceRoute(!!token, !!key);
  if (route === "none") {
    return { ok: false, error: "Sign in first — your evidence reports live on your account (a stored licence key also works)." };
  }
  const idem = (window.crypto && window.crypto.randomUUID)
    ? window.crypto.randomUUID()
    : ("pack-" + Date.now() + "-" + Math.random().toString(36).slice(2));
  try {
    const headers = { "content-type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    const res = await fetch("/api/evidence-usage", {
      method: "POST",
      headers: headers,
      body: JSON.stringify(route === "licence"
        ? { key: key, idempotency_key: idem }
        : { idempotency_key: idem }),
    });
    const data = await res.json().catch(function () { return {}; });
    if (!res.ok) return { ok: false, error: data.error || "Evidence reports are not available on this account." };
    return { ok: true, source: data.allowance_source || route };
  } catch (e) {
    return { ok: false, error: "Could not reach the server to count this report — the pack was not built." };
  }
}
async function onEvidenceClick(ev) {
  if (ev && ev.preventDefault) ev.preventDefault();
  // "Save pack to cloud" (web/cloud-pack.js) flags the
  // destination, then triggers this same build — allowance
  // counted once either way.
  var destination = "download";
  try {
    if (window.__WS_PACK_DESTINATION === "cloud") destination = "cloud";
    window.__WS_PACK_DESTINATION = null;
  } catch (e) {}
  const records = currentRecords();
  if (!records.length) {
    showDlg("Nothing to pack yet", "Run a search, a batch, or a deleted diff first — the evidence pack is built from the results on screen.");
    return;
  }
  const consumed = await consumeServerReport();
  if (!consumed.ok) {
    showDlg("Evidence pack unavailable", consumed.error + " See the Pricing page for Studio (10 reports) and pass options.");
    return;
  }
  const accountSource = consumed.source;
  const meta = (window.WS_OSINT && window.WS_OSINT.meta) || {};
  try {
    // Batch packs span many handles — the pack is named for the batch,
    // not for one handle (CDX rows carry no handle of their own).
    const pack = await buildEvidencePack(records, {
      network: meta.mode === "batch" ? "" : (records[0].network || ""),
      identifier: meta.mode === "batch" ? "batch" : (records[0].identifier || ""),
    });
    var cloudLine = "";
    if (destination === "cloud" && window.WS_CLOUD_PACK) {
      var up = await window.WS_CLOUD_PACK.uploadPack(pack,
        window.WS_CLOUD_PACK.browserDeps());
      if (up.ok) {
        showDlg("Evidence pack saved to cloud", pack.filename + " — " +
          pack.manifest.counts.records + " record(s). " + up.message);
        return;
      }
      cloudLine = " Cloud save failed: " + up.error +
        " The pack downloaded locally instead, so nothing was lost.";
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(pack.blob);
    a.download = pack.filename;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
    showDlg("Evidence pack downloaded", pack.filename + " — " + pack.manifest.counts.records + " record(s)" + cloudLine +
      (pack.manifest.counts.deleted ? ", " + pack.manifest.counts.deleted + " deleted" : "") +
      ". Verify it with sha256sum -c manifest.sha256 after unzipping. " +
      (accountSource === "pass"
        ? "The report was counted against your pass on the server."
        : "The report was counted against your server allowance."));
  } catch (e) {
    showDlg("Evidence pack could not be built", e.message);
  }
}
function initEvidencePack() {
  document.querySelectorAll(".evidence-pack-btn").forEach(function (b) {
    b.addEventListener("click", onEvidenceClick);
  });
}
(function init() {
  if (typeof document === "undefined") return;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initEvidencePack);
  } else {
    initEvidencePack();
  }
})();

if (typeof window !== "undefined") {
  // crc32 / zipStore live in zip-store.js (WS_ZIP_STORE); the pack
  // builder calls them as globals at runtime.
  window.WS_EVIDENCE_PACK = { buildEvidencePack: buildEvidencePack, sourceLabel: sourceLabel, sha256Hex: sha256Hex, PACK_FILES: PACK_FILES, evidenceRoute: evidenceRoute };
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { buildEvidencePack: buildEvidencePack, sourceLabel: sourceLabel, sha256Hex: sha256Hex, PACK_FILES: PACK_FILES, evidenceRoute: evidenceRoute, reportHtml: reportHtml, recordsCsv: recordsCsv };
}
