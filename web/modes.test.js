/* Node test for web/modes.js — broad-search fetch timeout.
 * modes.js is a browser script: it runs initModes() at load and reads
 * console.js globals ($, NETWORKS, fetchPattern, ...). This harness
 * loads it in a vm context with stubs, so the timeout logic is testable
 * without a browser and without waiting 120s (timeoutMs is injectable
 * on fetchPatternTimed / checkNetwork).
 * Run:  node web/modes.test.js
 * Exit 0 = a stalled archive fetch times out as TimeoutError (not an
 * AbortError, so it never looks like a user Stop), a real Stop still
 * propagates as AbortError, and a timed-out pattern is counted as a
 * failed pattern while the network check continues with the next one.
 */
"use strict";
const fs = require("fs");
const vm = require("vm");
const path = require("path");

let failures = 0;
let checks = 0;
function check(label, actual, expected) {
  checks += 1;
  const ok = actual === expected;
  if (!ok) failures += 1;
  console.log((ok ? "PASS" : "FAIL") + "  " + label + "  ->  " + JSON.stringify(actual) +
    (ok ? "" : "  (expected " + JSON.stringify(expected) + ")"));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeCtx(fetchPatternImpl, networks) {
  const els = {};
  function el() {
    const node = {
      innerHTML: "", hidden: false, disabled: false, textContent: "",
      value: "", style: {}, setAttribute() {}, addEventListener() {},
      click() {},
      // Generic DOM stubs (children / appendChild / removeChild) for
      // any code that rebuilds an element's contents.
      children: [],
      get firstChild() { return node.children[0] || null; },
      appendChild(child) { node.children.push(child); return child; },
      removeChild(child) {
        node.children = node.children.filter((c) => c !== child);
        return child;
      },
    };
    return node;
  }
  const sandbox = {
    console, setTimeout, clearTimeout, URL, URLSearchParams, AbortController,
    document: {
      querySelectorAll: () => [],
      getElementById: (id) => (els[id] || (els[id] = el())),
      body: { setAttribute() {} },
      createElement: () => el(),
      createTextNode: (text) => ({ textContent: text, nodeType: 3 }),
    },
    location: { search: "" },
    NETWORKS: networks,
    fetchPattern: fetchPatternImpl,
    $: (id) => sandbox.document.getElementById(id),
    cdxUrl: () => new URL("http://127.0.0.1/api/cdx"),
    currentCaps: () => ({ find_networks: 3 }),
    currentTier: () => "free",
    renderRows: () => {},
    setLastRows: () => {},
    recordHistory: () => {},
    recordUsage: () => {},
    search: async () => {},
    window: {},
  };
  sandbox.window.WS_SEARCH_JOB = require("./search-job.js");
  sandbox.module = { exports: {} };
  sandbox.exports = sandbox.module.exports;
  vm.createContext(sandbox);
  // presets-ui.js owns PRESETS / activatePreset / initPresets now
  // (modes.js re-exports them on WS_MODES) — load it first, in the
  // same order as index.html.
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, "presets-ui.js"), "utf8"),
    sandbox, { filename: "presets-ui.js" });
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, "modes.js"), "utf8"),
    sandbox, { filename: "modes.js" });
  return { sandbox, api: sandbox.module.exports };
}

const ROW = ["com,twitter)/jack/status/1", "20230101120000",
  "https://twitter.com/jack/status/1", "text/html", "200", "A", "1"];

async function main() {
  // --- production default ------------------------------------------------
  {
    const { api } = makeCtx(async () => [ROW], { x: { name: "X", patterns: ["p"] } });
    check("FETCH_TIMEOUT_MS is 120s", api.FETCH_TIMEOUT_MS, 120000);
  }

  // --- WS_MODES export: console.js reuses fetchPatternTimed ------------
  // Single search (console.js fetchSingle) calls the same wrapper, so
  // it must be on the WS_MODES export, not only in module.exports.
  {
    const { sandbox } = makeCtx(async () => [ROW], { x: { name: "X", patterns: ["p"] } });
    check("WS_MODES exposes fetchPatternTimed for console.js",
      typeof sandbox.window.WS_MODES.fetchPatternTimed, "function");
  }

  // --- fetchPatternTimed: fast fetch resolves normally -------------------
  {
    const { api } = makeCtx(async () => [ROW], { x: { name: "X", patterns: ["p"] } });
    const rows = await api.fetchPatternTimed("p", "jack", 20, "", "", undefined, 1000);
    check("timed fetch resolves rows", rows.length, 1);
  }

  // --- fetchPatternTimed: stalled fetch times out as TimeoutError --------
  // NOTE: the stub must honour the signal like real fetch does — a
  // promise that ignores abort never settles, and Node then exits
  // when the timer fires (no live handles left) instead of rejecting.
  {
    const hang = (pat, id, limit, from, to, signal) => new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => {
        const e = new Error("aborted"); e.name = "AbortError"; reject(e);
      });
    });
    const { api } = makeCtx(hang, { x: { name: "X", patterns: ["p"] } });
    let name = null;
    const t0 = Date.now();
    try {
      await api.fetchPatternTimed("p", "jack", 20, "", "", undefined, 50);
    } catch (e) { name = e && e.name; }
    check("stalled fetch throws TimeoutError", name, "TimeoutError");
    check("timeout fires promptly (ms)", Date.now() - t0 < 2000, true);
  }

  // --- fetchPatternTimed: a real Stop still propagates as AbortError -----
  {
    const jobCtrl = new AbortController();
    const { api } = makeCtx(
      (pat, id, limit, from, to, signal) => new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => {
          const e = new Error("aborted"); e.name = "AbortError"; reject(e);
        });
      }),
      { x: { name: "X", patterns: ["p"] } });
    setTimeout(() => jobCtrl.abort(), 10);
    let name = null;
    try {
      await api.fetchPatternTimed("p", "jack", 20, "", "", jobCtrl.signal, 5000);
    } catch (e) { name = e && e.name; }
    check("job abort propagates as AbortError (not TimeoutError)", name, "AbortError");
  }

  // --- checkNetwork: timed-out pattern counted, next pattern runs --------
  {
    const nets = { t: { name: "T", patterns: ["hang://p1", "ok://p2"] } };
    const hang = (pat, id, limit, from, to, signal) => new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => {
        const e = new Error("aborted"); e.name = "AbortError"; reject(e);
      });
    });
    const { api } = makeCtx((pat, id, limit, from, to, signal) => {
      if (pat.startsWith("hang://")) return hang(pat, id, limit, from, to, signal);
      return Promise.resolve([ROW, ["k2","20240101120000","https://twitter.com/jack/status/2","text/html","200","B","1"]]);
    }, nets);
    const r = await api.checkNetwork("t", "jack", 20, "", "", undefined, 50);
    check("timed-out pattern counted", r.failedPatterns, 1);
    check("later pattern still ran (count)", r.count, 2);
    check("network with rows is not failed", r.failed, false);
  }

  // --- checkNetwork: every pattern stalled -> failed network, no throw ---
  {
    const nets = { t: { name: "T", patterns: ["hang://p1", "hang://p2"] } };
    const hang = (pat, id, limit, from, to, signal) => new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => {
        const e = new Error("aborted"); e.name = "AbortError"; reject(e);
      });
    });
    const { api } = makeCtx(hang, nets);
    const t0 = Date.now();
    const r = await api.checkNetwork("t", "jack", 20, "", "", undefined, 50);
    check("all-stalled network returns (no hang)", r.failed, true);
    check("all-stalled counts both patterns", r.failedPatterns, 2);
    check("all-stalled finishes promptly (ms)", Date.now() - t0 < 2000, true);
  }

  // --- preset activation (honest-limits box moved to trust.html,
  // 2026-11-27): the homepage no longer carries the limits box or
  // the preset description line — Trust & safety holds them, the
  // homepage keeps only a link. activatePreset still arms the preset
  // (button state + broad search) and returns false for unknown ids.
  {
    const { sandbox } = makeCtx(async () => [ROW], { x: { name: "X", patterns: ["p"] } });
    const modes = sandbox.window.WS_MODES;
    // Fake preset buttons: querySelectorAll must return them, since
    // activatePreset sets aria-pressed on each.
    const buttons = ["catfish", "hiring", "legal"].map(function (id) {
      return { dataset: { preset: id }, _pressed: "false",
        setAttribute: function (k, v) { if (k === "aria-pressed") this._pressed = v; },
        getAttribute: function (k) { return k === "aria-pressed" ? this._pressed : null; } };
    });
    sandbox.document.querySelectorAll = function () { return buttons; };
    check("activatePreset catfish returns true",
      modes.activatePreset("catfish"), true);
    check("catfish button is pressed, others are not",
      buttons[0]._pressed === "true" && buttons[1]._pressed === "false" && buttons[2]._pressed === "false", true);
    check("preset activation checks broad search",
      sandbox.document.getElementById("broad").checked, true);
    modes.activatePreset("legal");
    check("switching preset moves aria-pressed",
      buttons[2]._pressed === "true" && buttons[0]._pressed === "false", true);
    check("unknown preset returns false",
      modes.activatePreset("bogus"), false);
  }


  // --- all-network: all checked, find_networks caps results SHOWN ---
  {
    const { api } = makeCtx(async () => [ROW], { x: { name: "X", patterns: ["p"] } });
    const perNet = [
      { net: "x", count: 5 }, { net: "ig", count: 0 },
      { net: "fb", count: 3 }, { net: "tt", count: 7 },
      { net: "yt", count: 1 },
    ];
    const free = api.splitBroad(perNet, 2);
    check("free shows first 2 networks with results",
      free.visible.map((p) => p.net).join(","), "x,fb");
    check("free locks the rest (count only)",
      free.locked.map((p) => p.net).join(","), "tt,yt");
    const starter = api.splitBroad(perNet, 7);
    check("starter shows up to 7, nothing locked here",
      starter.visible.length + "/" + starter.locked.length, "4/0");
    // Server slot race: x answered last and is count-only (no
    // samples); fb/tt claimed the slots and sent samples. The
    // visible pair must be the ones with rows, not x + fb.
    const raced = [
      { net: "x", count: 9, samples: [] },
      { net: "fb", count: 3, samples: [ROW] },
      { net: "tt", count: 7, samples: [ROW] },
    ];
    const freeRaced = api.splitBroad(raced, 2);
    check("count-only network does not take a visible slot",
      freeRaced.visible.map((p) => p.net).join(","), "fb,tt");
    check("count-only network is the locked teaser",
      freeRaced.locked.map((p) => p.net).join(","), "x");
  }
  {
    // searchBroad fetches EVERY network even on free (find_networks=3
    // in this harness): 5 networks in, 5 pattern fetches out.
    let fetches = 0;
    const nets = {};
    for (const n of ["a", "b", "c", "d", "e"]) nets[n] = { name: n.toUpperCase(), patterns: ["p-" + n] };
    const { sandbox, api } = makeCtx(async () => { fetches += 1; return [ROW]; }, nets);
    sandbox.activeJob = null;
    await api.searchBroad("jack", 10, "", "");
    check("broad checks all networks regardless of tier", fetches, 5);
    const status = sandbox.document.getElementById("status").textContent;
    check("status reports all checked + locked teaser",
      /5\/5 networks checked/.test(status) && status.includes("🔒"), true);
    const br = sandbox.document.getElementById("broad-results").innerHTML;
    check("locked teaser block rendered, locked rows not rendered",
      br.includes("locked-stack") && (br.match(/<h3>/g) || []).length === 3, true);
  }

  // --- coverage fallback: primary fails, broad index answers -----------
  {
    const { sandbox, api } = makeCtx(async () => { throw new Error("504"); },
      { instagram: { name: "Instagram", patterns: ["ig1", "ig2"] } });
    sandbox.window.WS_COMMONCRAWL = {
      patternsFor: () => ["instagram.com/{id}/*"],
      fetchCommoncrawlTimed: async () => [ROW, ["k2","20240101120000","https://www.instagram.com/jack/p/2/","text/html","200","B","1"]],
    };
    const r = await api.checkNetwork("instagram", "jack", 10, "", "");
    check("fallback rows counted", r.count, 2);
    check("fallback clears failed", r.failed, false);
    check("fallback source tagged", r.sampleSources[0], "commoncrawl");
  }
  {
    // Fallback answering empty = checked, not failed.
    const { sandbox, api } = makeCtx(async () => { throw new Error("504"); },
      { facebook: { name: "Facebook", patterns: ["fb1"] } });
    sandbox.window.WS_COMMONCRAWL = {
      patternsFor: () => ["facebook.com/{id}/*"],
      fetchCommoncrawlTimed: async () => [],
    };
    const r = await api.checkNetwork("facebook", "jack", 10, "", "");
    check("empty fallback is not failed", r.failed, false);
  }

  // --- broad search actually runs networks in parallel -----------------
  // Regression: SearchJob defaults to concurrency 1; modes.js must
  // pass BROAD_CONCURRENCY or prod stays sequential (~30s/network).
  {
    const { api } = makeCtx(async () => [ROW], { x: { name: "X", patterns: ["p"] } });
    const opts = api.broadJobOpts(() => {}, () => {});
    // Tuned 2026-12-12: 5-way/45s finished fast but 12/14 didn't
    // answer (CDX contention); 3-way/90s trades speed for coverage.
    check("broadJobOpts concurrency is 3", opts.concurrency, 3);
    check("broadJobOpts retry off (fallback covers failure)", opts.retry, false);
    check("broad deadline is 90s", api.BROAD_NETWORK_TIMEOUT_MS, 90000);
    check("broad stagger is 500ms", api.BROAD_STAGGER_MS, 500);
  }
  {
    let inFlight = 0, maxInFlight = 0;
    const nets = {};
    for (let i = 0; i < 14; i++) nets["n" + i] = { name: "N" + i, patterns: ["p" + i] };
    // Work (600ms) must exceed the 500ms stagger, as prod work
    // (~30s) does — otherwise worker 1 drains the queue alone.
    const { sandbox, api } = makeCtx(async () => {
      inFlight += 1; maxInFlight = Math.max(maxInFlight, inFlight);
      await sleep(600); inFlight -= 1; return [ROW];
    }, nets);
    sandbox.activeJob = null;
    const t0 = Date.now();
    await api.searchBroad("jack", 10, "", "");
    const elapsed = Date.now() - t0;
    check("broad max in-flight is 3 (parallel, capped)", maxInFlight, 3);
    // Sequential would be 14*600=8400ms; 3-way + stagger ~3400ms.
    check("broad elapsed < 5000ms (not sequential)", elapsed < 5000, true);
  }
  {
    // Fallback reserve: primary hangs, but only gets its 60% share
    // of the deadline — the fallback still has time to answer.
    // (Regression: primary ate the whole 45s, fallback got ~0ms.)
    const hang = (pat, id, limit, from, to, signal) => new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => {
        const e = new Error("aborted"); e.name = "AbortError"; reject(e);
      });
    });
    const { sandbox, api } = makeCtx(hang,
      { x: { name: "X", patterns: ["x1"] } });
    let ccCalled = false;
    sandbox.window.WS_GHOSTARCHIVE = {
      patternsFor: () => ["twitter.com/{id}/status/"],
      fetchGhostarchiveTimed: async () => [ROW],
    };
    sandbox.window.WS_COMMONCRAWL = {
      patternsFor: () => ["twitter.com/{id}/*"],
      fetchCommoncrawlTimed: async () => { ccCalled = true; return [ROW, ROW]; },
    };
    const t0 = Date.now();
    const r = await api.checkNetwork("x", "jack", 10, "", "", undefined, 300);
    check("hung primary leaves fallback time (rows)", r.count, 1);
    check("specialist fallback runs before broad crawl", r.sampleSources[0], "ghostarchive");
    check("broad crawl also runs (all sources x all networks)", ccCalled, true);
    check("checkNetwork respects total deadline (ms)", Date.now() - t0 < 1000, true);
  }

  // --- parity: broad X vs single X (0 vs 9, 2026-12-12) ----------
  {
    // First pattern hangs (twitter.com), second answers (x.com):
    // parallel patterns mean x.com is still queried inside the
    // primary slice instead of never reached.
    const hang = (pat, id, limit, from, to, signal) => new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => {
        const e = new Error("aborted"); e.name = "AbortError"; reject(e);
      });
    });
    const queried = [];
    const { sandbox, api } = makeCtx((pat, id, limit, from, to, signal) => {
      queried.push(pat);
      if (pat.includes("twitter.com")) return hang(pat, id, limit, from, to, signal);
      return Promise.resolve([ROW]);
    }, { x: { name: "X", patterns: ["https://twitter.com/{id}/status/*", "https://x.com/{id}/status/*"] } });
    sandbox.window.WS_GHOSTARCHIVE = {
      patternsFor: () => ["twitter.com/{id}/status/"],
      fetchGhostarchiveTimed: async () => [],
    };
    const r = await api.checkNetwork("x", "jack", 10, "20241212", "20261212", undefined, 200);
    check("parity: both X patterns queried", queried.length, 2);
    check("parity: x.com rows counted despite twitter hang", r.count, 1);
    check("parity: not failed", r.failed, false);
  }
  {
    // Specialist merge like single: primary thin, arquivo adds
    // rows (deduped against primary), broad crawl not needed.
    const ROW2 = ["com,twitter)/jack/status/2", "20240101120000",
      "https://twitter.com/jack/status/2", "text/html", "200", "B", "1"];
    const { sandbox, api } = makeCtx(async () => [ROW],
      { x: { name: "X", patterns: ["p1"] } });
    let ccCalled = false;
    sandbox.window.WS_ARQUIVO = {
      patternsFor: () => ["twitter.com/{id}/status/*"],
      fetchArquivoTimed: async () => [ROW, ROW2],
    };
    sandbox.window.WS_COMMONCRAWL = {
      patternsFor: () => ["twitter.com/{id}/*"],
      fetchCommoncrawlTimed: async () => { ccCalled = true; return [ROW2]; },
    };
    const r = await api.checkNetwork("x", "jack", 10, "", "");
    check("parity: specialist rows merged + deduped", r.count, 2);
    check("parity: broad crawl runs even when rows found", ccCalled, true);
  }
  {
    // 0 not established: primary fails, one specialist answers
    // empty, the other doesn't answer -> didn't-answer, not 0.
    const { sandbox, api } = makeCtx(async () => { throw new Error("504"); },
      { x: { name: "X", patterns: ["p1"] } });
    sandbox.window.WS_GHOSTARCHIVE = {
      patternsFor: () => ["twitter.com/{id}/status/"],
      fetchGhostarchiveTimed: async () => [],
    };
    sandbox.window.WS_ARQUIVO = {
      patternsFor: () => ["twitter.com/{id}/status/*"],
      fetchArquivoTimed: async () => { throw new Error("504"); },
    };
    const r = await api.checkNetwork("x", "jack", 10, "", "");
    check("parity: incomplete sources -> failed, not honest 0", r.failed, true);
    check("parity: count stays 0", r.count, 0);
  }

  console.log(failures === 0
    ? `\nmodes: ${checks} checks passed`
    : `\nmodes: ${failures}/${checks} checks FAILED`);
  // Set exitCode (don't call process.exit(): it can truncate the
  // piped stdout above before it flushes).
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
