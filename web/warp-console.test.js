/* WARP console wiring tests (#152/#155): exact-URL only, own
 * snapshot link, didn't-answer throws (never answered-empty).
 * Run: node web/warp-console.test.js (no deps, no network). */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log("PASS  " + name); }
  else { failed++; console.log("FAIL  " + name + (extra ? "  ->  " + extra : "")); }
}
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");

function loadConsole(fetchImpl) {
  const sandbox = {
    console, setTimeout, clearTimeout, URL, URLSearchParams,
    AbortController, fetch: fetchImpl,
    document: { getElementById: () => null, createElement: () => ({}) },
    location: { search: "", hostname: "archivecheck.northforgelabs.dev",
      protocol: "https:", origin: "https://archivecheck.northforgelabs.dev",
      href: "https://archivecheck.northforgelabs.dev/" },
    window: {
      WAYBACK_SOCIAL_CONFIG: {},
      WAYBACK_LICENCE: { planCaps: () => ({ archive_limit: 20,
        find_networks: 3, exports: ["csv"] }), tierLabel: () => "Free" },
    },
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(read("console.js"), sandbox, { filename: "console.js" });
  return sandbox;
}

(async () => {
  const calls = [];
  const row = ["", "20250601000000", "https://www.ndl.go.jp/", "", "", "", "",
    "/api/snapshot?s=6&ts=20250601000000&u=https%3A%2F%2Fwww.ndl.go.jp%2F&x=m"];
  const sb = loadConsole(async (url) => {
    calls.push(String(url));
    return { ok: true, status: 200,
      json: async () => [["urlkey", "timestamp", "original"], row] };
  });
  const W = sb.window.WS_WARP;
  check("WS_WARP exposed", !!W && typeof W.steps === "function");
  check("no step without exact URL (handle/keyword/broad)",
    W.steps({ urlPattern: null, addRow: () => true }).length === 0 &&
    W.steps({ addRow: () => true }).length === 0);
  const added = [];
  const steps = W.steps({ urlPattern: "https://www.ndl.go.jp/", limit: 20,
    from: "20200101", to: "20261231",
    addRow: (r, src) => { added.push([r, src]); return true; } });
  check("one exact-URL step, no upstream name in label",
    steps.length === 1 && !/warp|ndl/i.test(steps[0].label), steps[0] && steps[0].label);
  const out = await steps[0].run();
  check("rows added as warp source", added.length === 1 && added[0][1] === "warp" && out.length === 1);
  check("proxy URL carries url/limit/from/to",
    calls[0].includes("/api/warp?") && calls[0].includes("url=https%3A%2F%2Fwww.ndl.go.jp%2F") &&
    calls[0].includes("limit=20") && calls[0].includes("from=20200101") &&
    calls[0].includes("to=20261231"), calls[0]);
  check("archiveLink warp = own snapshot path",
    sb.archiveLink("warp", row[1], row[2], row[7]) ===
      "https://archivecheck.northforgelabs.dev" + row[7]);
  check("archiveLink warp fallback = s=6 own viewer",
    sb.archiveLink("warp", row[1], row[2], "https://example.jp/m")
      .startsWith("https://archivecheck.northforgelabs.dev/api/snapshot?s=6"));

  // Answered-empty (header only) resolves []; failure throws.
  const sbEmpty = loadConsole(async () => ({ ok: true, status: 200,
    json: async () => [["urlkey", "timestamp", "original"]] }));
  const empty = await sbEmpty.window.WS_WARP.steps({
    urlPattern: "https://example.jp/", limit: 5, addRow: () => true })[0].run();
  check("answered-empty resolves empty, distinct from failure", empty.length === 0);
  const sbDown = loadConsole(async () => ({ ok: false, status: 504,
    json: async () => ({ error: "didn't answer", source_state: "didnt_answer" }) }));
  let threw = false;
  try {
    await sbDown.window.WS_WARP.steps({
      urlPattern: "https://example.jp/", limit: 5, addRow: () => true })[0].run();
  } catch (e) { threw = /didn't answer/.test(e.message); }
  check("504 didnt_answer throws, never empty", threw);

  const con = read("console.js"), rr = read("render-rows.js");
  check("runWarp gated on postUrl + both, scope note present",
    con.includes('const runWarp = !!postUrl && !kwPanel && source === "both"') &&
    con.includes("Japanese public institutions only"));
  check("failedWarp + warpNote reach finishSearch both paths",
    (con.match(/failedWarp/g) || []).length >= 6 &&
    rr.includes("meta.failedWarp") && rr.includes("meta.warpNote"));
  check("no upstream name/link in public console copy",
    !/warp\.ndl|NDL Japan/i.test(con.split("WARP exact-URL source")[1] || ""));

  console.log("\nwarp-console: " + passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
