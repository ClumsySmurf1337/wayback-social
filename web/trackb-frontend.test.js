/* Track B frontend bug-hunt tests (2026-12-17): auth shell state
 * transitions, brand/host map, search-state wording (empty vs
 * didn't-answer vs unknown verdict), a11y labels, XSS/CSV escaping.
 * Run: node web/trackb-frontend.test.js (no deps, no browser). */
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

/* --- datepickers: invalid dates never roll over --- */
const DP = require("./datepickers.js");
check("parse compact valid", DP.parsePickerDate("20240229").getDate() === 29);
check("parse ISO valid", DP.parsePickerDate("2023-12-31").getMonth() === 11);
check("reject Feb 30 rollover", DP.parsePickerDate("20230230") === undefined);
check("reject month 13 rollover", DP.parsePickerDate("2023-13-01") === undefined);
check("reject non-leap Feb 29", DP.parsePickerDate("20230229") === undefined);
check("reject garbage", DP.parsePickerDate("not a date") === undefined);
check("reject empty/null/number", DP.parsePickerDate("") === undefined &&
  DP.parsePickerDate(null) === undefined && DP.parsePickerDate(20230101) === undefined);

/* --- batch pure helpers: XSS + CSV formula --- */
const B = require("./batch.js");
check("fmtTs formats numeric ts", B.fmtTs("20230101120000") === "2023-01-01 12:00");
check("fmtTs escapes markup ts", B.fmtTs("<script>alert(1)</script>").indexOf("<script>") === -1);
check("fmtTs empty", B.fmtTs("") === "" && B.fmtTs(null) === "");
check("safeHref blocks javascript:", B.safeHref("javascript:alert(1)") === "#");
check("safeHref blocks data:", B.safeHref("data:text/html,x") === "#");
check("safeHref blocks protocol-relative", B.safeHref("//evil.example/x") === "#");
check("safeHref allows https + escapes quote",
  B.safeHref('https://x.example/"onclick="y').indexOf('"onclick') === -1);
check("csvCell neutralizes formula", B.csvCell("=2+5").indexOf("'=2+5") !== -1);
check("csvCell neutralizes @/+/-", ["@SUM(A1)", "+1", "-1"].every((v) => B.csvCell(v).indexOf("'" + v) !== -1));
check("csvCell leaves normal text", B.csvCell("jack") === '"jack"');
check("csvCell doubles quotes", B.csvCell('a"b') === '"a""b"');

/* --- evidence pack report: href scheme + escaping --- */
const EP = require("./evidence-pack.js");
const report = EP.reportHtml(
  [{ original_post_url: "javascript:alert(1)", archived_post_url: "https://archivecheck.northforgelabs.dev/api/snapshot?s=1",
     archived_timestamp: "20230101120000", live_verdict: "unknown", available_post_text: "<b>x</b>" }],
  { identifier: "<i>jack</i>", network: "x", date_range: "2023", generated_at: "2026", tool_version: "1" },
  { "a.txt": "<hash>" });
check("evidence report blocks javascript: href", report.indexOf('href="javascript:') === -1);
check("evidence report escapes post text/identifier/hash",
  report.indexOf("<b>x</b>") === -1 && report.indexOf("<i>jack</i>") === -1 && report.indexOf("<hash>") === -1);
check("evidence csv neutralizes formula identifier",
  EP.recordsCsv([{ identifier: "=cmd" }]).indexOf("'=cmd") !== -1);
const CIT = require("./citations.js");
check("citation csv neutralizes formula",
  CIT.buildCitationCsv([{ identifier: "@cmd" }]).indexOf("'@cmd") !== -1);

/* --- render-rows in vm: verdict/date/search-state wording --- */
function loadRenderRows() {
  const els = {};
  const mk = () => ({ innerHTML: "", textContent: "", hidden: false, children: [],
    dataset: {}, appendChild(c) { this.children.push(c); } });
  const tbody = mk();
  const sandbox = {
    console, window: {},
    document: {
      querySelector: (s) => (s === "#results tbody" ? tbody : null),
      createElement: () => mk(),
    },
    $: (id) => (els[id] || (els[id] = mk())),
    setLastRows: () => {}, rowSource: () => "wayback", rowNet: () => "x",
    archiveLink: () => "https://archivecheck.northforgelabs.dev/api/snapshot?s=1",
    NETWORKS: { x: { name: "X" } },
    recordHistory: () => {}, recordUsage: () => {},
    lastRowsSource: [],
  };
  vm.createContext(sandbox);
  vm.runInContext(read("render-rows.js"), sandbox);
  return { sandbox, els, tbody };
}
{
  const { sandbox, els, tbody } = loadRenderRows();
  check("unknown verdict is its own label",
    /unknown/.test(sandbox.statusLabel({ live_verdict: "unknown", 4: "200" })) &&
    !/not checked/.test(sandbox.statusLabel({ live_verdict: "unknown", 4: "200" })));
  check("unchecked 200 says not checked", /not checked live/.test(sandbox.statusLabel({ 4: "200" })));
  check("deleted verdict label", /No longer live/.test(sandbox.statusLabel({ live_verdict: "deleted" })));
  check("live verdict label", sandbox.statusLabel({ live_verdict: "live" }) === "Live");
  check("safeHref blocks javascript:", sandbox.safeHref("JaVaScRiPt:alert(1)") === "#");
  sandbox.renderRows([["", "not-a-date!!", "javascript:alert(1)", "", "200"]], ["wayback"]);
  const html = tbody.children[0].innerHTML;
  check("invalid ts renders 'no date', href neutralized",
    html.indexOf("no date") !== -1 && html.indexOf('href="javascript:') === -1, html);
  sandbox.finishSearch([], [], 10, { net: "x", id: "jack", failed: 2 });
  check("empty + didn't-answer is NOT confirmed empty",
    /not a confirmed empty/.test(els.status.textContent), els.status.textContent);
  sandbox.finishSearch([["", "20260101000000", "https://x.com/example/status/connect.sid", "text/html", "200"]], ["wayback"], 10, { net: "x", id: "example", failed: 1 });
  check("index URL is not claimed to be a verified post",
    /unique URL/.test(els.status.textContent) && !/unique post/.test(els.status.textContent) &&
    /may be incomplete/.test(els.status.textContent), els.status.textContent);
  check("result stats count URLs rather than verified posts", /unique URLs/.test(els.stats.innerHTML), els.stats.innerHTML);
  sandbox.finishSearch([], [], 10, { net: "x", id: "jack", failed: 0 });
  check("clean empty says no captures found",
    /No captures found/.test(els.status.textContent), els.status.textContent);
  sandbox.finishSearch([], [], 10, { net: "x", id: "jack", stopped: true, failed: 2 });
  check("stopped stays distinct from failed/empty",
    /stopped/i.test(els.status.textContent), els.status.textContent);
}

/* --- auth-ui: nav handler cleared on signed-in; fallback brand --- */
{
  const A = require("./auth.js");
  const nav = { textContent: "", attrs: {}, onclick: null,
    setAttribute(k, v) { this.attrs[k] = v; } };
  const area = { innerHTML: "", textContent: "" };
  const doc = {
    readyState: "complete", addEventListener: () => {},
    querySelector: (s) => (s === ".nav-signin" ? nav : null),
    querySelectorAll: () => [],
    getElementById: (id) => (id === "auth-area" ? area : null),
    documentElement: { setAttribute: () => {} },
  };
  const sandbox = { console, document: doc,
    window: { WS_AUTH: A, WAYBACK_SOCIAL_CONFIG: {},
      location: { hostname: "archivecheck.northforgelabs.dev", pathname: "/pricing.html", search: "" } } };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(read("auth-ui.js"), sandbox);
  const Ui = sandbox.window.WS_AUTH;
  A._setClerk({ user: null, session: null, addListener: () => {} });
  A._setStatus("signed-out"); Ui.renderAuth();
  check("signed-out nav is Sign in with handler",
    nav.textContent === "Sign in" && typeof nav.onclick === "function");
  A._setClerk({ user: { id: "u1", firstName: "Jo" }, session: null, addListener: () => {} });
  Ui.renderAuth();
  check("signed-in nav is My account, stale sign-in handler cleared",
    nav.textContent === "My account" && nav.onclick === null && nav.attrs.href === "/dashboard.html");
  check("clerk fallback brand is ArchiveCheck (main)",
    Ui._clerkOptions().localization.signIn.start.title === "Sign in to ArchiveCheck",
    Ui._clerkOptions().localization.signIn.start.title);
}

/* --- brand/host map --- */
{
  const Br = require("./branding.js");
  const cases = [
    ["archivecheck.northforgelabs.dev", "ArchiveCheck"],
    ["deletedproof.northforgelabs.dev", "DeletedProof"],
    ["handlehistory.northforgelabs.dev", "HandleHistory"],
    ["posttrace.northforgelabs.dev", "PostTrace"],
    ["pastproof.northforgelabs.dev", "PastProof"],
    ["develop.deletedproof.pages.dev", "ArchiveCheck"],
    ["app.deletedproof.northforgelabs.dev", "DeletedProof"],
    ["verify.deletedproof.northforgelabs.dev", "HandleHistory"],
    ["osint.deletedproof.northforgelabs.dev", "PostTrace"],
    ["legal.deletedproof.northforgelabs.dev", "PastProof"],
    ["unknown.example.com", "ArchiveCheck"],
    ["WWW.DELETEDPROOF.NORTHFORGELABS.DEV:443", "DeletedProof"],
  ];
  cases.forEach(([host, name]) =>
    check("brand " + host + " -> " + name, Br.getBrand(host, "").name === name));
  check("?brand preview ignored on prod host",
    Br.getBrand("deletedproof.northforgelabs.dev", "?brand=legal").name === "DeletedProof");
}

/* --- static: asset version, labels, dialogs, overflow guards --- */
{
  const htmlFiles = fs.readdirSync(__dirname).filter((f) => f.endsWith(".html"))
    .concat(["guides/index.html"]);
  const versions = new Set();
  htmlFiles.forEach((f) => {
    const s = read(f);
    (s.match(/\?v=([0-9a-z]+)/g) || []).forEach((m) => versions.add(m.slice(3)));
    // every form control has a label[for] or aria-label
    const labelFors = new Set([...s.matchAll(/<label[^>]*\bfor="([^"]+)"/g)].map((m) => m[1]));
    [...s.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)].forEach((m) => {
      const tag = m[0];
      const id = (tag.match(/\bid="([^"]+)"/) || [])[1];
      check(f + " control labelled: " + (id || tag.slice(0, 40)),
        /aria-label=/.test(tag) || (id && labelFors.has(id)) ||
        /type="(?:hidden|checkbox)"/.test(tag), tag);
    });
    [...s.matchAll(/<dialog\b[^>]*>/g)].forEach((m) =>
      check(f + " dialog has accessible name", /aria-(label|labelledby)=/.test(m[0]), m[0]));
  });
  check("single asset version across pages", versions.size === 1, [...versions].join(","));
  check("asset version is 20261221a", versions.has("20261221a"));
  const css = read("site.css") + read("v5.css");
  check("responsive: table scroll + dialog viewport cap + img cap",
    /\.table-responsive\{[^}]*overflow-x:auto/.test(css) &&
    /dialog\.app-dialog\{[^}]*calc\(100vw/.test(css) &&
    /img,svg,video\{max-width:100%/.test(css));
  check("date alt-input labelling wired in datepickers.js",
    /altInput\.setAttribute\("aria-label"/.test(read("datepickers.js")));
}

console.log("\ntrackb-frontend.test.js: " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
