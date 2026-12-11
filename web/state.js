/* wayback-social web — cross-page rows (state.js).
 * The console search runs on the homepage; the research tools run on
 * research.html. A navigation is a fresh page load, so the rows the
 * tools work on have to survive it: finishSearch / broad search /
 * batch save the current rows here, research.html loads them back.
 * sessionStorage, same tab only — the rows are never uploaded, never
 * persisted past the tab, and a corrupt entry reads as "no rows".
 * Loaded before console.js / render-rows.js / modes.js / batch.js
 * (they call WS_STATE.saveRows, guarded so the pages still work
 * without this file). No build step. No external-tool text.
 */
(function () {
  "use strict";

  var KEY = "ws_rows_v1";

  function store() {
    try {
      if (typeof sessionStorage !== "undefined") return sessionStorage;
    } catch (e) { /* storage unavailable (private mode) — in-memory only */ }
    return null;
  }

  // rows: CDX row arrays; nets: parallel network ids (null = the
  // console's selected network); sources: parallel archive ids
  // ("wayback" | "arquivo" | "ghostarchive" | "commoncrawl").
  // meta: {id, net, url, mode} — what the search was, for the
  // research page's summary line. Rows are capped at 5000 so one
  // search can never fill the tab's storage quota (a CDX row is
  // ~200 bytes as JSON; 5000 ≈ 1 MB). The console itself can hold
  // more rows than that (a Studio search caps at 25,000) — the
  // research tools see the first 5000.
  function saveRows(rows, nets, sources, meta) {
    var s = store();
    if (!s) return false;
    try {
      s.setItem(KEY, JSON.stringify({
        rows: (rows || []).slice(0, 5000),
        nets: nets || [],
        sources: sources || [],
        meta: meta || {},
        savedAt: new Date().toISOString(),
      }));
      return true;
    } catch (e) { return false; }
  }

  function loadRows() {
    var s = store();
    if (!s) return null;
    var raw;
    try { raw = s.getItem(KEY); } catch (e) { return null; }
    if (!raw) return null;
    try {
      var data = JSON.parse(raw);
      if (!data || !Array.isArray(data.rows)) return null;
      return data;
    } catch (e) { return null; }
  }

  function clearRows() {
    var s = store();
    if (!s) return;
    try { s.removeItem(KEY); } catch (e) {}
  }

  // Filter rows by archive source — the research page's per-source
  // filter (advanced override, for evidence provenance). "all" (or a
  // missing/unknown value) returns the rows untouched — an unknown
  // value fails open (show everything), never hides every row.
  // Pure: takes a {rows, nets, sources} bundle, returns a filtered bundle.
  var KNOWN_SOURCES = { wayback: 1, arquivo: 1, ghostarchive: 1, commoncrawl: 1 };
  function filterBySource(bundle, source) {
    if (!bundle || !Array.isArray(bundle.rows)) return bundle;
    if (!source || source === "all" || !KNOWN_SOURCES[source]) return bundle;
    var rows = [], nets = [], sources = [];
    var srcs = bundle.sources || [];
    bundle.rows.forEach(function (r, i) {
      if ((srcs[i] || "wayback") === source) {
        rows.push(r);
        nets.push((bundle.nets || [])[i] !== undefined ? bundle.nets[i] : null);
        sources.push(srcs[i] || "wayback");
      }
    });
    return { rows: rows, nets: nets, sources: sources, meta: bundle.meta || {} };
  }

  var api = { saveRows: saveRows, loadRows: loadRows, clearRows: clearRows, filterBySource: filterBySource, KEY: KEY };

  if (typeof window !== "undefined") window.WS_STATE = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
