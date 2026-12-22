/* OSINT research tools — batch mode + section routing
 * (issue #13 follow-up). Lives on research.html (it used to be the
 * #osint-tools section of index.html); osint. opens with it as the
 * primary mode, legal. opens with the Citations tab, app. opens it
 * too. Other hosts keep it collapsed behind a toggle — same tool,
 * same caps, same archive.
 *
 * Batch: paste `NETWORK @handle` lines (one per line, same format as
 * the package batch file), capped to the tier's batch_targets. Each
 * target is one SearchJob step (progress + Pause / Stop / Resume
 * reuse web/search-job.js — no second job machine). Results are
 * grouped per target with CSV/JSON download. Batch runs the same
 * all-sources search as the homepage per target (#113, via
 * modes.js collectSourceRows) and reports per-target how many
 * index parts answered; the per-source
 * filter on this page narrows the rows the citations and evidence
 * pack below include — it does not change what batch runs.
 *
 * The deleted-diff mode lives in web/diff.js (same section, its own
 * file — one job per file); citations in web/citations.js; the
 * evidence pack in web/evidence-pack.js. Shared state
 * (window.WS_OSINT) and the tab/routing init live here.
 *
 * No build step. Browser + Node for the pure helpers (module.exports
 * guard at the bottom). No external-tool text anywhere on the page.
 */
"use strict";

/* --- Pure helpers (node-testable) ---------------------------------- */
// Parse batch lines: `NETWORK @handle`, one per line. Blank lines and
// `#` comments are ignored; a bad line is reported, not fatal.
// Each error echoes the skipped line itself (truncated) so the user
// can see WHICH line was skipped — the reason alone ("unknown
// network 'not'") doesn't say that.
function shortLine(raw) {
  const s = String(raw || "").trim();
  return s.length > 60 ? s.slice(0, 57) + "…" : s;
}
function parseTargets(text) {
  const targets = [], errors = [];
  const nets = (typeof NETWORKS !== "undefined") ? NETWORKS : {};
  (text || "").split(/\n/).forEach(function (raw, i) {
    const line = raw.trim();
    if (!line || line[0] === "#") return;
    const parts = line.split(/\s+/);
    if (parts.length < 2) {
      errors.push("line " + (i + 1) + ": need NETWORK and handle — e.g. `x jack` — \"" + shortLine(raw) + "\"");
      return;
    }
    const net = parts[0].toLowerCase();
    const id = parts[1].replace(/^@/, "");
    if (!nets[net]) { errors.push("line " + (i + 1) + ": unknown network '" + parts[0] + "' — \"" + shortLine(raw) + "\""); return; }
    if (!id) { errors.push("line " + (i + 1) + ": missing handle — \"" + shortLine(raw) + "\""); return; }
    targets.push({ net: net, id: id });
  });
  return { targets: targets, errors: errors };
}


function ownSnapshot(code, ts, orig, extra) {
  var origin = (typeof location !== "undefined" && /^https?:$/.test(location.protocol))
    ? location.origin : "https://archivecheck.northforgelabs.dev";
  var q = "?s=" + code + "&ts=" + encodeURIComponent(ts || "") + "&u=" + encodeURIComponent(orig || "");
  if (extra) q += "&x=" + encodeURIComponent(extra);
  return origin + "/api/snapshot" + q;
}
function snapshotCode(src){return {wayback:"1",arquivo:"2",ghostarchive:"3",commoncrawl:"4",memgator:"5"}[src]||"1";}
function fmtTs(ts) {
  // Only a numeric timestamp is formatted; anything else is escaped
  // text (callers insert this into innerHTML).
  return /^\d{12}/.test(String(ts || ""))
    ? ts.slice(0, 4) + "-" + ts.slice(4, 6) + "-" + ts.slice(6, 8) + " " +
      ts.slice(8, 10) + ":" + ts.slice(10, 12)
    : esc(ts || "");
}
function safeHref(u) {
  return /^https?:\/\//i.test(String(u || "")) ? esc(u) : "#";
}
function esc(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/* --- Shared state + browser wiring (needs console.js globals) ------- */
var WS_OSINT = { rows: [], nets: [], meta: null, diffRows: null };

function currentCapsLocal() {
  try { return currentCaps(); } catch (e) { return { archive_limit: 10, batch_targets: 1 }; } // pricing.yaml free limits
}
function setOsintRows(rows, nets, meta, sources) {
  WS_OSINT.rows = rows; WS_OSINT.nets = nets; WS_OSINT.meta = meta;
  WS_OSINT.sources = sources || rows.map(function () { return "wayback"; });
  try { setLastRows(rows, nets, WS_OSINT.sources); } catch (e) {}
  // Cross-page rows (web/state.js): batch runs on research.html, so
  // its rows are already where the tools are — but persisting them
  // means a return visit (or a reload) still sees the last batch.
  if (typeof window !== "undefined" && window.WS_STATE) {
    try { window.WS_STATE.saveRows(rows, nets, WS_OSINT.sources, { id: null, net: null, url: null, mode: "batch", targets: (meta && meta.targets) || null }); } catch (e) {}
  }
}

// One batch target: the same all-sources search as the homepage
// (#113) — every index part that covers the network, merged and
// deduped, with the per-source outcome kept for the status line.
// A target "didn't answer" only when NO part answered and none
// produced rows; partial answers are labelled, never zeroed.
async function checkTarget(net, id, limit, from, to, signal) {
  const collect = window.WS_MODES && window.WS_MODES.collectSourceRows;
  if (!collect) throw new Error("search modules didn't finish loading");
  const res = await collect({ net: net, id: id, limit: limit,
    from: from || "", to: to || "", signal: signal });
  const order = res.rows.map(function (r, i) { return i; })
    .sort(function (a, b) { return String(res.rows[a][1]).localeCompare(String(res.rows[b][1])); });
  return { net: net, id: id, count: res.rows.length,
    rows: order.map(function (i) { return res.rows[i]; }),
    sources: order.map(function (i) { return res.sources[i]; }),
    partsAnswered: res.partsAnswered, partsTotal: res.partsTotal,
    partsFailed: res.partsFailed,
    failed: res.rows.length === 0 && res.partsAnswered === 0,
    failedPatterns: res.partsFailed };
}

var BATCH_PREVIEW_ROWS = 5; // preview rows per target; downloads carry all found
function batchEmptyLine(p) {
  if (p.failed) return "Couldn\u2019t confirm any captures for this target \u2014 the index didn\u2019t answer, so this is not a confirmed empty result. Retry in a minute.";
  if (p.partsFailed) return "No captures for this target in the parts of the index that answered \u2014 " + p.partsFailed + " part(s) didn\u2019t answer, so this is not a confirmed empty result. Retry, check the spelling, or widen the range.";
  return "No captures for this target. Check the spelling, try another network, or widen the range \u2014 some networks are barely archived.";
}
function renderBatch(perTarget, totalTargets, stopped, skippedNote) {
  const found = perTarget.filter(function (p) { return p.count; });
  const failed = perTarget.filter(function (p) { return p.failed; });
  const bits = ["Batch done: " + found.length + "/" + perTarget.length +
    " targets found captures" + (totalTargets > perTarget.length ? " (" + totalTargets + " lines, tier cap " + perTarget.length + ")" : "") + "."];
  if (skippedNote) bits.push(skippedNote);
  if (stopped) bits.push("Stopped early — partial results.");
  if (failed.length) bits.push(failed.length + " target(s) didn't answer (" + failed.map(function (p) { return "@" + p.id; }).join(", ") + ") — results may be incomplete.");
  const gateMsg = window.WS_API_AUTH ? window.WS_API_AUTH.gateMessage() : "";
  if (gateMsg) bits.push(gateMsg);
  $("batch-status").textContent = bits.join(" ");
  const flat = [], nets = [], flatSources = [];
  perTarget.forEach(function (p) { p.rows.forEach(function (r, i) {
    flat.push(r); nets.push(p.net);
    flatSources.push((p.sources || [])[i] || "wayback"); }); });
  setOsintRows(flat, nets, { mode: "batch", targets: perTarget.length }, flatSources);
  $("batch-results").innerHTML = perTarget.map(function (p) {
    const phrase = window.WS_MODES && window.WS_MODES.sourcePartsPhrase
      ? window.WS_MODES.sourcePartsPhrase(p) : "";
    const head = "<h3>" + esc(NETWORKS[p.net].name) + " @" + esc(p.id) + " — " +
      (p.failed ? "didn't answer" : p.count + " capture" + (p.count === 1 ? "" : "s")) +
      (phrase ? ' <span class="muted">(' + esc(phrase) + ")</span>" : "") + "</h3>";
    if (!p.rows.length) return head + '<p class="muted">' + esc(batchEmptyLine(p)) + "</p>";
    const rowsHtml = p.rows.slice(0, BATCH_PREVIEW_ROWS).map(function (r, i) {
      return "<tr><td>" + fmtTs(r[1]) + "</td><td><a href=\"" + safeHref(r[2]) + "\" target=\"_blank\" rel=\"noopener\">" + esc(r[2]) + "</a></td>" +
        "<td><a href=\"" + safeHref(ownSnapshot(snapshotCode((p.sources || [])[i]), r[1], r[2], r[7])) + "\" target=\"_blank\" rel=\"noopener\">snapshot</a></td></tr>";
    }).join("");
    return head + '<div class="table-responsive"><table class="table table-hover align-middle"><thead><tr><th scope="col">Archived</th><th scope="col">Post</th><th scope="col">Snapshot</th></tr></thead><tbody>' + rowsHtml + "</tbody></table></div>" +
      (p.rows.length > BATCH_PREVIEW_ROWS ? '<p class="muted">Preview: showing ' + BATCH_PREVIEW_ROWS + ' of ' + p.rows.length + ' captures for this target — the other ' + (p.rows.length - BATCH_PREVIEW_ROWS) + ' are in the CSV/JSON download, not omitted.</p>' : "");
  }).join("");
  $("batch-actions").hidden = !flat.length;
  try { recordHistory("batch", perTarget.length + " targets", flat.length); recordUsage(); } catch (e) {}
}

async function runBatch() {
  const parsed = parseTargets($("batch-lines").value);
  // The skipped-line notice is set here, then the progress text
  // overwrites the status while the job runs — so it is carried in
  // `skippedNote` and re-attached by renderBatch when the job ends.
  const skippedNote = parsed.errors.length
    ? "Skipped " + parsed.errors.length + " line(s): " + parsed.errors.join("; ")
    : "";
  if (skippedNote) {
    $("batch-status").textContent = skippedNote;
    if (!parsed.targets.length) return;
  }
  if (!parsed.targets.length) {
    $("batch-status").textContent = "Add at least one target first — one per line, e.g. `x jack`. No search was run.";
    return;
  }
  // Bot check first (no-op when unconfigured): batch runs its own
  // fetches, and on research.html there may never have been a
  // console search to obtain a token first — without this, the
  // proxy requests go out token-less.
  if (!await ensureSearchToken()) {
    $("batch-status").textContent = "Bot check didn't complete — no search was run. Try again.";
    return;
  }
  const caps = currentCapsLocal();
  const limit = Math.min(parseInt($("batch-limit").value) || 20, caps.archive_limit);
  let targets = parsed.targets;
  if (targets.length > caps.batch_targets) {
    $("batch-status").textContent = "Your plan runs " + caps.batch_targets + " handles at a time — running the first " + caps.batch_targets + " of " + targets.length + ".";
    targets = targets.slice(0, caps.batch_targets);
  } else {
    if (window.WS_API_AUTH) window.WS_API_AUTH.clearGate();
  $("batch-status").textContent = "Batch running: " + targets.length + " target(s)…";
  }
  const SJ = window.WS_SEARCH_JOB;
  const perTarget = [];
  const steps = targets.map(function (t) {
    return { label: NETWORKS[t.net].name + " @" + t.id,
      run: async function (signal) { return checkTarget(t.net, t.id, limit, "", "", signal); } };
  });
  const job = new SJ.SearchJob(steps, {
    onProgress: function (p) {
      $("batch-status").textContent = "Batch: " + p.done + "/" + p.total + " targets done…";
    },
    onState: function (s) { if (s === "done" || s === "failed" || s === "stopped") $("batch-go").disabled = false; },
  });
  SJ.bindSearchControls(job, {
    bar: $("batch-progress"), barFill: $("batch-fill"), barText: $("batch-text"),
    pauseBtn: $("batch-pause"), stopBtn: $("batch-stop"), resumeBtn: $("batch-resume"),
  });
  if (activeJob && activeJob !== job) activeJob.abandon();
  activeJob = job;
  $("batch-go").disabled = true;
  job.start();
  for (;;) {
    await job.settled();
    perTarget.length = 0;
    job.results.forEach(function (r) {
      perTarget.push(r.ok ? r.value : { net: r.label, id: "", count: 0, rows: [], failed: true, failedPatterns: 1 });
    });
    renderBatch(perTarget, parsed.targets.length, job.state === "stopped", skippedNote);
    if (job.state !== "stopped") break;
    if (!(await job.waitForResume())) return;
  }
  $("batch-go").disabled = false;
}

function csvCell(v) { var s = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return "\"" + s.replace(/"/g, "\"\"") + "\""; }
// JSON export is a paid-tier format (free exports CSV only) — same gate
// as the main console's Download JSON button. Shared with diff.js.
function jsonExportAllowed() {
  if (currentCapsLocal().exports.includes("json")) return true;
  showDlg("JSON export needs Starter",
    "Your tier exports CSV only. Starter ($9 launch) adds JSON; Pro adds JSONL + HTML. See Pricing in the menu.");
  return false;
}
function downloadBatch(fmt) {
  const rows = WS_OSINT.rows, nets = WS_OSINT.nets;
  if (!rows.length) { $("batch-status").textContent = "Nothing to download yet — run a batch that finds captures first."; return; }
  if (fmt === "json" && !jsonExportAllowed()) return;
  if (fmt === "csv") {
    const head = "network,identifier,archived_timestamp,original_post_url,archived_post_url,archived_statuscode,archived_mimetype\n";
    const body = rows.map(function (r, i) {
      return [nets[i] || "", "", r[1], r[2], ownSnapshot(snapshotCode((WS_OSINT.sources || [])[i]), r[1], r[2], r[7]), r[4], r[3]].map(csvCell).join(",");
    }).join("\n");
    download("archivecheck-batch.csv", head + body, "text/csv");
  } else {
    download("archivecheck-batch.json", JSON.stringify(rows.map(function (r, i) {
      return { network: nets[i] || "", archived_timestamp: r[1], original_post_url: r[2],
        archived_post_url: ownSnapshot(snapshotCode((WS_OSINT.sources || [])[i]), r[1], r[2], r[7]),
        archived_statuscode: r[4], archived_mimetype: r[3] };
    }), null, 2), "application/json");
  }
}

// --- Tabs + host routing ------------------------------------------------
// osint. opens with this section as the primary mode (Batch tab);
// legal. opens with the Citations tab; app. opens it too (Batch).
// Other hosts keep the panels collapsed behind the toggle — same
// tool, same caps, same archive, one click away.
function showTab(tab) {
  ["batch", "diff", "citations"].forEach(function (t) {
    const panel = $("osint-panel-" + t);
    if (panel) panel.hidden = t !== tab;
    const btn = document.querySelector('[data-osint-tab="' + t + '"]');
    if (btn) { btn.setAttribute("aria-selected", t === tab ? "true" : "false");
      btn.tabIndex = t === tab ? 0 : -1; }
  });
}
function initOsintTools() {
  // Brand from the body attribute when branding.js already ran;
  // otherwise resolve it from the hostname directly (branding.js
  // exposes ArchiveBranding.resolveBrand) — never depend on
  // listener ordering.
  var brand = document.body.getAttribute("data-brand");
  if (!brand && typeof window !== "undefined" && window.ArchiveBranding && window.ArchiveBranding.resolveBrand) {
    try { brand = window.ArchiveBranding.resolveBrand(window.location.hostname, window.location.search); } catch (e) { brand = null; }
  }
  brand = brand || "apex";
  const panels = $("osint-panels");
  const toggle = $("osint-toggle");
  const open = brand === "osint" || brand === "legal" || brand === "app";
  if (panels) panels.hidden = !open;
  if (toggle) {
    toggle.setAttribute("aria-pressed", open ? "true" : "false");
    toggle.textContent = open ? "Hide research tools" : "Research tools — batch, deleted diff, citations";
    toggle.addEventListener("click", function () {
      const now = panels.hidden;
      panels.hidden = !now;
      toggle.setAttribute("aria-pressed", now ? "true" : "false");
      toggle.textContent = now ? "Hide research tools" : "Research tools — batch, deleted diff, citations";
    });
  }
  showTab(brand === "legal" ? "citations" : "batch");
  var osintTabs = Array.prototype.slice.call(
    document.querySelectorAll("[data-osint-tab]"));
  osintTabs.forEach(function (b, i) {
    b.addEventListener("click", function () { showTab(b.dataset.osintTab); });
    b.addEventListener("keydown", function (e) {
      var j = e.key === "ArrowRight" ? (i + 1) % osintTabs.length
        : e.key === "ArrowLeft" ? (i - 1 + osintTabs.length) % osintTabs.length
        : e.key === "Home" ? 0
        : e.key === "End" ? osintTabs.length - 1 : -1;
      if (j < 0) return;
      e.preventDefault();
      showTab(osintTabs[j].dataset.osintTab); osintTabs[j].focus();
    });
  });
  const bg = $("batch-go"); if (bg) bg.addEventListener("click", runBatch);
  const bc = $("batch-csv"); if (bc) bc.addEventListener("click", function () { downloadBatch("csv"); });
  const bj = $("batch-json"); if (bj) bj.addEventListener("click", function () { downloadBatch("json"); });
  // The diff tab wires itself (web/diff.js) — guarded so batch.js
  // still works standalone in the node tests.
  if (typeof window !== "undefined" && window.WS_DIFF && window.WS_DIFF.initDiff) {
    window.WS_DIFF.initDiff();
  }
}

(function init() {
  if (typeof document === "undefined") return;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initOsintTools);
  } else {
    initOsintTools();
  }
})();

if (typeof window !== "undefined") {
  window.WS_OSINT = WS_OSINT;
  // init is exported so the E2E suite can drive routing per brand
  // (localhost cannot resolve the real subdomain hostnames — /etc/hosts
  // is read-only in the sandbox; hostname -> brand is covered by
  // branding.test.js + the SSR middleware suite instead).
  window.WS_OSINT_TOOLS = { parseTargets: parseTargets, runBatch: runBatch, showTab: showTab, init: initOsintTools };
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { parseTargets: parseTargets, fmtTs: fmtTs, safeHref: safeHref, csvCell: csvCell, esc: esc, BATCH_PREVIEW_ROWS: BATCH_PREVIEW_ROWS, batchEmptyLine: batchEmptyLine };
}
