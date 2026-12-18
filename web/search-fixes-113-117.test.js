/* Regression tests: search fixes #113-#117 (Track A, 2026-12-15).
 * Run: node web/search-fixes-113-117.test.js
 * #113 batch/diff all-sources collector (modes.js collectSourceRows)
 * #114 broad fallbacks unconditional even when primary fills cap
 * #115 keyword date upstream + paging (server test in
 *      functions/api/arquivo-keyword.test.mjs; client URL here)
 * #116 live rows obey date range; free clamp surfaced (static)
 * #117 Deleted tab live-check wiring (static + pure counts)
 */
"use strict";
const fs = require("fs");
const vm = require("vm");
const path = require("path");
let failures = 0, checks = 0;
function check(label, actual, expected) {
  checks += 1;
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures += 1;
  console.log((ok ? "PASS" : "FAIL") + "  " + label + "  ->  " +
    JSON.stringify(actual) + (ok ? "" : "  (expected " + JSON.stringify(expected) + ")"));
}
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const row = (ts, url) => ["", ts, url, "text/html", "200", "", ""];

function makeModes(fetchPatternImpl, networks, windowExtra) {
  const els = {};
  const el = () => ({ innerHTML: "", hidden: false, disabled: false,
    textContent: "", value: "", style: {}, children: [],
    setAttribute() {}, addEventListener() {}, click() {},
    appendChild(c) { this.children.push(c); return c; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; } });
  const sandbox = {
    console, setTimeout, clearTimeout, URL, URLSearchParams, AbortController,
    document: { querySelectorAll: () => [],
      getElementById: (id) => (els[id] || (els[id] = el())),
      body: { setAttribute() {} }, createElement: () => el(),
      createTextNode: (t) => ({ textContent: t }) },
    location: { search: "", hostname: "localhost" },
    NETWORKS: networks, fetchPattern: fetchPatternImpl,
    $: (id) => sandbox.document.getElementById(id),
    currentCaps: () => ({ find_networks: 3 }), currentTier: () => "free",
    renderRows: () => {}, setLastRows: () => {},
    recordHistory: () => {}, recordUsage: () => {}, search: async () => {},
    window: Object.assign({}, windowExtra || {}),
  };
  sandbox.window.WS_SEARCH_JOB = require("./search-job.js");
  sandbox.module = { exports: {} }; sandbox.exports = sandbox.module.exports;
  vm.createContext(sandbox);
  vm.runInContext(read("presets-ui.js"), sandbox, { filename: "presets-ui.js" });
  vm.runInContext(read("modes.js"), sandbox, { filename: "modes.js" });
  return { sandbox, api: sandbox.module.exports };
}

(async () => {
  // --- #113 collector merges all sources, dedupes, reports parts ---
  {
    const calls = [];
    const src = (name, rows) => ({
      patternsFor: () => ["pat-" + name],
      ["fetch" + name + "Timed"]: async (opts) => { calls.push(name); return rows; },
    });
    const { api } = makeModes(
      async () => [row("20230101000000", "https://twitter.com/jack/status/1")],
      { x: { name: "X", patterns: ["p1"] } },
      {
        WS_ARQUIVO: src("Arquivo", [row("20230201000000", "https://twitter.com/jack/status/2")]),
        WS_GHOSTARCHIVE: { patternsFor: () => ["g"],
          fetchGhostarchiveTimed: async () => { throw new Error("down"); } },
        WS_COMMONCRAWL: src("Commoncrawl",
          [row("20230101000000", "https://twitter.com/jack/status/1")]), // dup of primary
        WS_EXTRA_SOURCES: { steps: (ctx) => [{ label: "live", run: async () => {
          ctx.addRow(row("20261201000000", "https://twitter.com/jack/status/9"));
          ctx.addRow(row("20230301000000", "https://twitter.com/jack/status/3"));
        } }] },
      });
    const res = await api.collectSourceRows({ net: "x", id: "jack", limit: 10,
      from: "20230101", to: "20231231" });
    check("#113 all source modules queried", calls.sort(), ["Arquivo", "Commoncrawl"]);
    check("#113 merged+deduped rows (dup + out-of-range live dropped)",
      res.rows.map((r) => r[2]).sort(),
      ["https://twitter.com/jack/status/1", "https://twitter.com/jack/status/2",
       "https://twitter.com/jack/status/3"]);
    check("#113 sources parallel to rows", res.sources.length, res.rows.length);
    check("#113 parts answered/total (ghost down)", [res.partsAnswered, res.partsTotal], [4, 5]);
    check("#113 phrase honest, no upstream name",
      api.sourcePartsPhrase(res),
      "4 of 5 index parts answered — results may be incomplete");
  }
  // --- #114 broad: fallbacks run even when primary fills the cap ---
  {
    let fallbackRan = false;
    const { api } = makeModes(
      async () => [row("20230101000000", "https://twitter.com/jack/status/1"),
                   row("20230201000000", "https://twitter.com/jack/status/2")],
      { x: { name: "X", patterns: ["p1"] } },
      { WS_ARQUIVO: { patternsFor: () => ["a"],
          fetchArquivoTimed: async () => { fallbackRan = true;
            return [row("20230301000000", "https://twitter.com/jack/status/3")]; } } });
    const res = await api.checkNetwork("x", "jack", 2, "", "", undefined, 5000);
    check("#114 fallback ran despite count==limit", fallbackRan, true);
    check("#114 count stays capped per network", res.count, 2);
    check("#114 newest sample from fallback kept",
      res.samples.some((r) => r[2].endsWith("/3")), true);
    // live row outside range dropped in broad add() (#116)
    const { api: api2 } = makeModes(async () => [],
      { bluesky: { name: "Bluesky", patterns: ["p"] } },
      { WS_EXTRA_SOURCES: { steps: (ctx) => [{ label: "live", run: async () => {
          ctx.addRow(row("20261201000000", "https://bsky.app/profile/j/post/9"));
          ctx.addRow(row("20200601000000", "https://bsky.app/profile/j/post/1"));
        } }] } });
    const res2 = await api2.checkNetwork("bluesky", "j", 10, "20200101", "20201231",
      undefined, 5000);
    check("#116 broad live rows filtered by range", res2.count, 1);
  }
  // --- #115 client direct keyword URL carries dates upstream ---
  {
    const aq = read("arquivo.js");
    check("#115 client keyword sends from/to upstream",
      aq.includes('u.searchParams.set("from", opts.from)') &&
      aq.includes('opts.to + "235959"'), true);
    const srv = read("../functions/api/arquivo.js");
    check("#115 server keyword pages with offset",
      srv.includes("KEYWORD_MAX_PAGES") && srv.includes('"offset"'), true);
  }
  // --- #116 clamp surfaced + live-posts server filter (static) ---
  {
    const con = read("console.js");
    check("#116 free clamp note + to-before-floor explanation",
      con.includes("Free plan range starts") &&
      con.includes("ends before the Free plan"), true);
    check("#116 badge says per-network cap",
      con.includes("per network in All-networks"), true);
    const lp = read("../functions/api/live-posts.js");
    check("#116 live-posts server filters from/to + clamp",
      lp.includes("clampFromDate") && lp.includes('params.get("to")'), true);
    const ex = read("extra-sources.js");
    check("#116 extra-sources passes from/to to live-posts",
      ex.includes("from: ctx.from, to: ctx.to"), true);
  }
  // --- #113 batch/diff route through collector (static) ---
  {
    check("#113 batch uses collectSourceRows",
      read("batch.js").includes("collectSourceRows"), true);
    check("#113 diff uses collectSourceRows + sources",
      read("diff.js").includes("collectSourceRows") &&
      read("diff.js").includes("dedupePosts(rows, net, id, rowSources)"), true);
    const { dedupePosts } = require("./diff.js");
    const d = dedupePosts(
      [row("20230101000000", "https://x.com/jack/status/1")], "x", "jack", ["arquivo"]);
    check("#113 dedupePosts carries source", d.posts[0].source, "arquivo");
    check("#113 snapshot code follows source",
      d.posts[0].archived_post_url.includes("s=2"), true);
  }
  // --- #117 Deleted tab wiring (static) ---
  {
    const rt = read("results-tabs.js");
    check("#117 paid live-check top-25 wired after finishSearch",
      rt.includes("maybeLiveCheck()") && rt.includes("LIVE_CHECK_TOP = 25") &&
      rt.includes('tier() === "free"'), true);
    check("#117 broad Deleted labelled not-checked, never 0",
      rt.includes('" (not checked)"'), true);
    check("#117 unknown never becomes deleted",
      rt.includes('v.live_verdict === "unknown") return'), true);
  }
  // --- #114 broad copy honest (static) ---
  {
    const m = read("modes.js");
    check("#114 status states per-network cap + samples-only export",
      m.includes("captures per network; newest") &&
      m.includes("downloads contain those shown samples only"), true);
  }
  console.log("\nsearch-fixes-113-117: " + checks + " checks, " + failures + " failure(s)");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
