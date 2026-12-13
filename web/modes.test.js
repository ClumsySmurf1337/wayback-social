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
      // Include both a duplicate capture and a distinct capture from the later pattern.
      const laterCapture = [...ROW];
      laterCapture[1] = "20230102120000";
      return Promise.resolve([ROW, ROW, laterCapture]);
    }, nets);
    const r = await api.checkNetwork("t", "jack", 20, "", "", undefined, 50);
    check("timed-out pattern counted", r.failedPatterns, 1);
    check("later pattern still ran (distinct capture count)", r.count, 2);
    check("later pattern skips identical captures", r.samples.map(row => row[1]).join(","),
      "20230101120000,20230102120000");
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

  console.log(failures === 0
    ? `\nmodes: ${checks} checks passed`
    : `\nmodes: ${failures}/${checks} checks FAILED`);
  // Set exitCode (don't call process.exit(): it can truncate the
  // piped stdout above before it flushes).
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
