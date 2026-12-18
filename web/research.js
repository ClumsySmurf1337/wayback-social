/* wayback-social web — research page boot (research.js).
 * research.html is the tools page (batch, deleted diff, citations,
 * evidence pack). It loads the console scripts so the tools share
 * the same globals, but it has no search form of its own: the rows
 * it works on come from the last search in this tab, carried
 * over in sessionStorage by web/state.js (same tab, never uploaded).
 * This file restores those rows into the console's shared state
 * (setLastRows / WS_CONSOLE.getRows), renders the summary line, and
 * wires the per-source filter — an advanced override that limits
 * which archives' captures the citations and evidence pack below
 * include, for proving capture provenance. The search itself always
 * runs all archives (no source picker on the homepage); the filter
 * only narrows the rows the tools below see.
 * Loaded after batch.js (its initOsintTools wires the tabs). No
 * build step. No external-tool text anywhere on the page.
 */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };

  function esc(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
  function describeRows(bundle) {
    var n = bundle.rows.length;
    var meta = bundle.meta || {};
    var what = meta.url
      ? "this post"
      : (meta.id ? "@" + esc(meta.id) : "the last search");
    var where = meta.net ? " on " + esc(meta.net) : "";
    var perSource = {};
    (bundle.sources || []).forEach(function (s) { perSource[s || "wayback"] = (perSource[s || "wayback"] || 0) + 1; });
    var parts = Object.keys(perSource).sort().map(function (s) {
      var label = "ArchiveCheck index";
      return label + ": " + perSource[s];
    });
    return "<b>" + n + " capture" + (n === 1 ? "" : "s") + "</b> from " + what + where +
      (parts.length ? " (" + parts.join(" · ") + ")" : "") +
      " — run a search in the <a href=\"/dashboard.html#search\">Dashboard</a> to replace them.";
  }

  function currentFilter() {
    var sel = $("source");
    return (sel && sel.value) || "all";
  }

  function renderSummary() {
    var box = $("research-summary");
    if (!box) return;
    var bundle = (typeof window !== "undefined" && window.WS_STATE)
      ? window.WS_STATE.loadRows() : null;
    if (!bundle || !bundle.rows.length) {
      box.innerHTML = "No search results yet — run a search in the <a href=\"/dashboard.html#search\">Dashboard</a> first, then come back here. " +
        "Batch and the deleted diff can also run on their own below, without a search.";
      return;
    }
    var filtered = window.WS_STATE.filterBySource(bundle, currentFilter());
    box.innerHTML = describeRows(bundle) +
      (filtered.rows.length !== bundle.rows.length
        ? "<br>Source filter: showing <b>" + filtered.rows.length + "</b> of " + bundle.rows.length +
          " captures in the citations and evidence pack below."
        : "");
  }

  function initResearch() {
    var bundle = (typeof window !== "undefined" && window.WS_STATE)
      ? window.WS_STATE.loadRows() : null;
    // Restore the rows into the console's shared state so the
    // citations and evidence pack (which read WS_CONSOLE.getRows())
    // see the same captures as the homepage search did.
    if (bundle && bundle.rows.length && typeof setLastRows === "function") {
      try { setLastRows(bundle.rows, bundle.nets, bundle.sources); } catch (e) {}
    }
    renderSummary();
    var sel = $("source");
    if (sel) sel.addEventListener("change", renderSummary);
  }

  if (typeof window !== "undefined") {
    window.WS_RESEARCH = { initResearch: initResearch, renderSummary: renderSummary, describeRows: describeRows, currentFilter: currentFilter };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initResearch);
    } else {
      initResearch();
    }
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { describeRows: describeRows };
  }
})();
