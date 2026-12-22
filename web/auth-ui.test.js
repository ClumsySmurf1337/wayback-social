/* Node tests for web/auth-ui.js — sign-in must never fail silently.
 * Run: node web/auth-ui.test.js  (no deps, no browser, no Clerk account).
 * The Clerk SDK itself is never loaded here; _setClerk injects fakes,
 * and document/window are stubs. 2026-11-27 the preview rendered a
 * Sign in button whose click did nothing — openSignIn() threw inside
 * Clerk and the throw escaped the click handler, with no error
 * anywhere on the page. These tests prove every failure path now
 * writes its reason where the user can see it.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const A = require("./auth.js");

let passed = 0;
let failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log("PASS  " + name); }
  else { failed++; console.log("FAIL  " + name + (extra ? "  ->  " + extra : "")); }
}

/* Minimal DOM stub: elements by id, each with textContent/innerHTML
 * and addEventListener. document.readyState "complete" so the IIFE
 * boots immediately (initAuth runs, but with no key it renders the
 * "unconfigured" state — harmless here). */
function makeDom(ids) {
  const els = {};
  for (const id of ids) {
    els[id] = { id, textContent: "", innerHTML: "", _listeners: {},
      addEventListener: function (ev, fn) { this._listeners[ev] = fn; },
      showModal: function () { this._modalShown = true; } };
  }
  return {
    els,
    getElementById: function (id) { return els[id] || null; },
    createElement: function () { return { setAttribute: function () {}, }; },
    head: { appendChild: function () {} },
    readyState: "complete",
    addEventListener: function () {},
  };
}

function loadUi(documentStub, windowExtra) {
  const sandbox = {
    window: Object.assign(
      { WS_AUTH: A, WAYBACK_SOCIAL_CONFIG: {} }, windowExtra || {}),
    document: documentStub,
    URLSearchParams,
    console,
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  const src = fs.readFileSync(path.join(__dirname, "auth-ui.js"), "utf8");
  vm.runInContext(src, sandbox);
  return sandbox.window.WS_AUTH;
}

function fakeClerk(overrides) {
  return Object.assign({ user: null, session: null, addListener: function () {} }, overrides);
}

/* --- 1. openSignIn that throws: no throw escapes, reason is visible --- */
(function () {
  const dom = makeDom(["auth-area"]);
  const Ui = loadUi(dom);
  Ui._setClerk(fakeClerk({ openSignIn: function () { throw new Error("Clerk was not loaded with Ui components"); } }));
  let threw = false, ret = null;
  try { ret = Ui.openSignIn(); } catch (e) { threw = true; }
  check("throwing openSignIn does not escape", threw === false);
  check("throwing openSignIn returns false", ret === false);
  check("throwing openSignIn writes its reason to #auth-area",
    dom.els["auth-area"].textContent.indexOf("Clerk was not loaded with Ui components") !== -1,
    dom.els["auth-area"].textContent);
})();

/* --- 2. clerk with no open/mount methods: visible "not loaded" --- */
(function () {
  const dom = makeDom(["auth-area", "auth-modal", "auth-mount"]);
  const Ui = loadUi(dom);
  Ui._setClerk(fakeClerk({}));
  const ret = Ui.openSignIn();
  check("no open/mount methods returns false", ret === false);
  check("no open/mount methods says UI components not loaded",
    dom.els["auth-area"].textContent.indexOf("UI components not loaded") !== -1,
    dom.els["auth-area"].textContent);
})();

/* --- 3. working openSignIn: returns true, no error text --- */
(function () {
  const dom = makeDom(["auth-area"]);
  const Ui = loadUi(dom);
  let opened = false;
  Ui._setClerk(fakeClerk({ openSignIn: function () { opened = true; } }));
  const ret = Ui.openSignIn();
  check("working openSignIn returns true", ret === true && opened === true);
  check("working openSignIn writes no error", dom.els["auth-area"].textContent === "");
})();

/* --- 4. no clerk at all: visible "not loaded" --- */
(function () {
  const dom = makeDom(["auth-area"]);
  const Ui = loadUi(dom);
  Ui._setClerk(null);
  const ret = Ui.openSignIn();
  check("no clerk returns false", ret === false);
  check("no clerk says service not loaded",
    dom.els["auth-area"].textContent.indexOf("not loaded") !== -1,
    dom.els["auth-area"].textContent);
})();

/* --- 5. dashboard fallback: no #auth-area, error goes to #account-status --- */
(function () {
  const dom = makeDom(["account-status"]);
  const Ui = loadUi(dom);
  Ui._setClerk(fakeClerk({ openSignIn: function () { throw new Error("boom"); } }));
  const ret = Ui.openSignIn();
  check("dashboard error returns false", ret === false);
  check("dashboard error lands in #account-status",
    dom.els["account-status"].textContent.indexOf("boom") !== -1,
    dom.els["account-status"].textContent);
})();

/* --- 6. mount fallback still works when openSignIn is absent --- */
(function () {
  const dom = makeDom(["auth-area", "auth-modal", "auth-mount"]);
  const Ui = loadUi(dom);
  let mounted = null;
  Ui._setClerk(fakeClerk({ mountSignIn: function (el) { mounted = el; } }));
  const ret = Ui.openSignIn();
  check("mount fallback returns true", ret === true && mounted === dom.els["auth-mount"]);
  check("mount fallback shows the dialog", dom.els["auth-modal"]._modalShown === true);
  check("mount fallback writes no error", dom.els["auth-area"].textContent === "");
})();

/* --- 7. UI bundle loads from the Frontend API host and is passed to load() ---
 * 2026-11-27 the preview rendered Sign in but openSignIn() threw
 * "Clerk was not loaded with Ui components": only the SDK script was
 * loaded, never ui.browser.js. The boot's initAuth (which runs on
 * load with the sandbox config) is the code under test here: it must
 * request BOTH scripts and hand the UI constructor to clerk.load(). */
async function testUiBundleLoads() {
  const key = "pk_test_" + Buffer.from("example.clerk.accounts.dev$").toString("base64");
  const scripts = [];
  const dom = makeDom(["auth-area"]);
  dom.createElement = function () {
    const s = { setAttribute: function () {}, };
    scripts.push(s);
    return s;
  };
  const sandbox = {
    window: { WS_AUTH: A, WAYBACK_SOCIAL_CONFIG: { CLERK: { publishable_key: key, enabled: true } } },
    document: dom,
    console,
    atob: function (s) { return Buffer.from(s, "base64").toString("binary"); },
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  const src = fs.readFileSync(path.join(__dirname, "auth-ui.js"), "utf8");
  vm.runInContext(src, sandbox);
  const tick = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  // The boot's initAuth requests the SDK script first, then waits for it.
  await tick(50);
  check("UI fix: SDK script requested first", scripts.length === 1,
    scripts.map(function (s) { return s.src; }).join(", "));
  check("UI fix: SDK script is clerk.browser.js",
    scripts[0] && scripts[0].src.indexOf("clerk.browser.js") !== -1,
    scripts[0] && scripts[0].src);
  // Fake the SDK bundle defining window.Clerk, then fire its onload.
  let loadOptions = null, statusAtLoad = null;
  A._setClerk(null);
  A._setStatus("loading");
  const fakeClerk = {
    user: null, session: null, addListener: function () {},
    load: async function (opts) { loadOptions = opts; statusAtLoad = A._state().status; },
  };
  sandbox.window.Clerk = fakeClerk;
  scripts[0].onload();
  // Now initAuth requests the UI bundle from the Frontend API host.
  await tick(50);
  check("UI fix: UI script requested second", scripts.length === 2,
    scripts.map(function (s) { return s.src; }).join(", "));
  check("UI fix: UI script comes from the Frontend API host",
    scripts[1] && scripts[1].src === "https://example.clerk.accounts.dev/npm/@clerk/ui@1/dist/ui.browser.js",
    scripts[1] && scripts[1].src);
  // Fake the UI bundle defining its constructor, then fire its onload.
  function FakeUI() {}
  sandbox.window.__internal_ClerkUICtor = FakeUI;
  scripts[1].onload();
  for (let i = 0; i < 100 && loadOptions === null; i++) await tick(10);
  check("UI fix: clerk.load() receives the UI constructor",
    loadOptions && loadOptions.ui && loadOptions.ui.ClerkUI === FakeUI,
    JSON.stringify(loadOptions && Object.keys(loadOptions)));
  check("UI fix: no premature signed-out sync before clerk.load()",
    statusAtLoad === "loading", String(statusAtLoad));
  check("UI fix: successful load renders the Sign in button",
    dom.els["auth-area"].innerHTML.indexOf("auth-signin") !== -1,
    dom.els["auth-area"].innerHTML);
}

/* --- 8. production-host guard: blocked fallback never loads the dev key ---
 * 2026-11-27 the live site silently ran production sign-ins against
 * the dev Clerk instance because auth-ui fell back to the static dev
 * key whenever /api/config returned no key. When runtime-config
 * reports clerkStaticFallbackBlocked, initAuth must NOT load the SDK
 * with the static key — no script requested, no Sign in button. */
async function testProdGuard() {
  const scripts = [];
  const dom = makeDom(["auth-area"]);
  dom.createElement = function () {
    const s = { setAttribute: function () {}, };
    scripts.push(s);
    return s;
  };
  const sandbox = {
    window: {
      WS_AUTH: A,
      WAYBACK_SOCIAL_CONFIG: { CLERK: { publishable_key: "pk_test_dev123", enabled: true } },
      WS_RUNTIME_CONFIG: {
        get: async function () {
          return {
            clerk: { publishable_key: null, enabled: false },
            turnstile: { site_key: null, enabled: false },
            clerkStaticFallbackBlocked: true,
          };
        },
      },
    },
    document: dom,
    console,
    atob: function (s) { return Buffer.from(s, "base64").toString("binary"); },
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  const src = fs.readFileSync(path.join(__dirname, "auth-ui.js"), "utf8");
  vm.runInContext(src, sandbox);
  const tick = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  await tick(50);
  check("guard: blocked fallback requests no SDK script", scripts.length === 0,
    scripts.map(function (s) { return s.src; }).join(", "));
  check("guard: blocked fallback renders no Sign in button",
    dom.els["auth-area"].innerHTML.indexOf("auth-signin") === -1,
    dom.els["auth-area"].innerHTML);
}

/* --- Clerk localization/appearance: per-host brand titles, visible
 * primary button (blank Continue fix). --- */
(function () {
  const dom = makeDom(["auth-area"]);
  const Ui = loadUi(dom);
  const opts = Ui._clerkOptions();
  // No branding.js loaded: fallback is the main brand, ArchiveCheck
  // (archivecheck host + preview), not DeletedProof.
  check("clerk sign-in title carries brand",
    opts.localization.signIn.start.title === "Sign in to ArchiveCheck",
    opts.localization.signIn.start.title);
  check("clerk sign-up title carries brand",
    opts.localization.signUp.start.title.indexOf("ArchiveCheck") !== -1);
  check("clerk primary button has explicit colors",
    opts.appearance.elements.formButtonPrimary.color === "#ffffff" &&
    !!opts.appearance.elements.formButtonPrimary.backgroundColor);
  check("clerk colorPrimary falls back to apex accent without branding",
    opts.appearance.variables.colorPrimary === "#454cd0" &&
    opts.appearance.elements.formButtonPrimary.backgroundColor === "#454cd0",
    opts.appearance.variables.colorPrimary);
})();

/* --- Clerk appearance follows the per-host brand accent/ink --- */
(function () {
  const dom = makeDom(["auth-area"]);
  const Ui = loadUi(dom, {
    location: { hostname: "app.deletedproof.northforgelabs.dev" },
    ArchiveBranding: {
      getBrand: function (host) {
        return host === "app.deletedproof.northforgelabs.dev"
          ? { name: "DeletedProof", accent: "#53dacb",
              theme: { accent: "#53dacb", ink: "#092d29" } }
          : { name: "ArchiveCheck", accent: "#454cd0",
              theme: { accent: "#454cd0", ink: "#ffffff" } };
      },
    },
  });
  const opts = Ui._clerkOptions();
  check("clerk sign-in title carries subdomain brand",
    opts.localization.signIn.start.title === "Sign in to DeletedProof",
    opts.localization.signIn.start.title);
  check("clerk colorPrimary uses brand accent",
    opts.appearance.variables.colorPrimary === "#53dacb" &&
    opts.appearance.elements.formButtonPrimary.backgroundColor === "#53dacb",
    opts.appearance.variables.colorPrimary);
  check("clerk on-primary text uses brand ink",
    opts.appearance.variables.colorTextOnPrimaryBackground === "#092d29" &&
    opts.appearance.elements.formButtonPrimary.color === "#092d29");
})();

/* --- Auth gate: account content hidden signed out, prompt shown;
 * signed in flips both (dashboard/research, 2026-12-12). --- */
(function () {
  const dom = makeDom(["auth-area"]);
  const req = { hidden: true }, guest = { hidden: false }, skel = { hidden: true };
  const signinBtn = {}, signupBtn = {};
  dom.querySelectorAll = function (sel) {
    return { "[data-auth-required]": [req], "[data-auth-guest]": [guest],
             "[data-auth-loading]": [skel],
             "[data-auth-signin]": [signinBtn],
             "[data-auth-signup]": [signupBtn] }[sel] || [];
  };
  const Ui = loadUi(dom);
  /* No Clerk report yet (status loading): NO login flash — guest
   * prompt and account content both hidden, skeleton shown. */
  Ui._setStatus("loading");
  Ui.applyAuthGate();
  check("gate: loading hides sign-in prompt (no login flash)", guest.hidden === true);
  check("gate: loading hides account content", req.hidden === true);
  check("gate: loading shows skeleton", skel.hidden === false);
  Ui._setClerk(fakeClerk({}));
  Ui.applyAuthGate();
  check("gate: signed out hides skeleton", skel.hidden === true);
  check("gate: signed out hides account content", req.hidden === true);
  check("gate: signed out shows sign-in prompt", guest.hidden === false);
  check("gate: prompt buttons wired",
    typeof signinBtn.onclick === "function" &&
    typeof signupBtn.onclick === "function");
  Ui._setClerk(fakeClerk({ user: { id: "u1", firstName: "T" } }));
  Ui.applyAuthGate();
  check("gate: signed in shows account content", req.hidden === false);
  check("gate: signed in hides sign-in prompt", guest.hidden === true);
  Ui._setClerk(null);
})();

/* --- Prod Pages alias: no banner, sign-in redirects canonical --- */
(function () {
  const dom = makeDom(["auth-area"]);
  const loc = { hostname: "deletedproof.pages.dev", pathname: "/dashboard.html",
    search: "", href: "" };
  const Ui = loadUi(dom, { location: loc });
  check("alias detected", Ui._isProdAlias() === true);
  check("alias canonical url", Ui._canonicalUrl() ===
    "https://archivecheck.northforgelabs.dev/dashboard.html", Ui._canonicalUrl());
  Ui.openSignIn();
  check("alias sign-in redirects canonical", loc.href ===
    "https://archivecheck.northforgelabs.dev/dashboard.html", loc.href);
  check("alias no error banner",
    dom.els["auth-area"].textContent.indexOf("couldn't") === -1,
    dom.els["auth-area"].textContent);
})();

/* --- Reopen after close unmounts first; show-then-mount; OAuth
 * return URL (empty dialog / can't sign back in, 2026-12-14) --- */
(function () {
  const dom = makeDom(["auth-area", "auth-modal", "auth-mount"]);
  const order = [];
  dom.els["auth-modal"].showModal = function () { this.open = true; order.push("show"); };
  dom.els["auth-modal"].close = function () { this.open = false; order.push("close"); };
  const Ui = loadUi(dom);
  let mounts = 0, unmounts = 0, lastProps = null;
  Ui._setClerk(fakeClerk({
    mountSignIn: function (el, props) { mounts++; lastProps = props; order.push("mount"); },
    unmountSignIn: function () { unmounts++; order.push("unmount"); },
  }));
  check("reopen: first open mounts", Ui.openSignIn() === true && mounts === 1);
  check("reopen: dialog shown before mount (not zero-size)",
    order.indexOf("show") !== -1 && order.indexOf("show") < order.indexOf("mount"),
    order.join(","));
  check("reopen: OAuth/email return lands on dashboard",
    lastProps && lastProps.fallbackRedirectUrl === "/dashboard.html" &&
    lastProps.afterSignInUrl === "/dashboard.html", JSON.stringify(lastProps));
  dom.els["auth-modal"].close();
  if (dom.els["auth-modal"]._listeners.close) dom.els["auth-modal"]._listeners.close();
  check("reopen: close unmounts Clerk component", unmounts === 1, String(unmounts));
  check("reopen: sign back in remounts fresh",
    Ui.openSignIn() === true && mounts === 2, order.join(","));
  Ui._setClerk(null);
})();

/* --- No #auth-area/#account-status (pricing/research): error
 * banner is created instead of failing silently --- */
(function () {
  const dom = makeDom([]);
  let banner = null;
  dom.createElement = function () {
    return { setAttribute: function () {} };
  };
  dom.body = { firstChild: null, insertBefore: function (el) { banner = el; } };
  const Ui = loadUi(dom);
  Ui._setClerk(null);
  check("banner: openSignIn without clerk returns false", Ui.openSignIn() === false);
  check("banner: visible error banner created",
    !!banner && banner.textContent.indexOf("couldn't open") !== -1,
    banner && banner.textContent);
})();

/* --- The signed-out Dashboard route returns to the public entry --- */
(function () {
  const dom = makeDom(["auth-area"]);
  dom.querySelectorAll = function () { return []; };
  dom.documentElement = { setAttribute: function () {} };
  let replaced = null;
  loadUi(dom, { location: {
    hostname: "deletedproof.northforgelabs.dev", pathname: "/dashboard.html",
    search: "", href: "", replace: function (u) { replaced = u; },
  } });
  check("gate: unconfigured dashboard returns to homepage sign-in", replaced === "/?auth=signin",
    String(replaced));
})();

/* Public pages stay reachable without exposing protected sections. */
(function () {
  const original = A._state;
  try {
    for (const pathname of ["/research.html", "/"]) {
      for (const status of ["signed-out", "signed-in"]) {
        const dom = makeDom([]);
        const protectedSection = { hidden: null };
        dom.querySelectorAll = function (selector) {
          return selector === "[data-auth-required]" ? [protectedSection] : [];
        };
        dom.documentElement = { setAttribute: function () {} };
        let replaced = null;
        A._state = function () { return { status, user: status === "signed-in" ? { id: "test" } : null, signingOut: false }; };
        const Ui = loadUi(dom, { location: { hostname: "localhost", pathname, search: "", replace: function (value) { replaced = value; } } });
        Ui.applyAuthGate();
        const expected = status === "signed-in" && pathname === "/" ? "/dashboard.html" : null;
        check("gate: " + status + " can view " + pathname, replaced === expected, String(replaced));
        if (expected === null) check("gate: " + status + " protected visibility on " + pathname, protectedSection.hidden === (status !== "signed-in"));
      }
    }
  } finally { A._state = original; }
})();

/* A signed-out Dashboard request must never render a Dashboard shell. */
(function () {
  const original = A._state;
  try {
    for (const status of ["signed-out", "signed-in"]) {
      const dom = makeDom([]);
      dom.querySelectorAll = function () { return []; };
      dom.documentElement = { setAttribute: function () {} };
      let replaced = null;
      A._state = function () { return { status, user: status === "signed-in" ? { id: "test" } : null, signingOut: false }; };
      const Ui = loadUi(dom, { location: { hostname: "localhost", pathname: "/dashboard.html", search: "", replace: function (value) { replaced = value; } } });
      Ui.applyAuthGate();
      check("route: " + status + " Dashboard destination", status === "signed-in" ? replaced === null : replaced === "/?auth=signin", String(replaced));
    }
  } finally { A._state = original; }
})();

/* --- auth-hint stamps the values site.css keys off ("1"/"0") --- */
(function () {
  const src = fs.readFileSync(path.join(__dirname, "auth-hint.js"), "utf8");
  const css = fs.readFileSync(path.join(__dirname, "site.css"), "utf8");
  function stamp(v) {
    let out = null;
    const sandbox = {
      localStorage: { getItem: function () { return v; } },
      document: { documentElement: { setAttribute: function (k, val) { out = val; } } },
    };
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox);
    return out;
  }
  check("hint: signed-in stamps 1", stamp("1") === "1");
  check("hint: signed-out stamps 0 (hides bottom tabs pre-paint)", stamp("0") === "0");
  check("hint: unknown stays unknown", stamp(null) === "unknown");
  check("hint: site.css keys shell off 0/1",
    css.indexOf('data-auth-hint="0"') !== -1 && css.indexOf('data-auth-hint="1"') !== -1);
})();

/* --- Sign out must call core once (recursion bug 2026-12-14) --- */
(function () {
  const dom = makeDom(["auth-area"]);
  let calls = 0;
  const orig = A.signOut;
  A.signOut = function () { calls++; return Promise.resolve(); };
  const Ui = loadUi(dom);
  return Ui.signOut().then(function () {
    check("signOut calls core exactly once", calls === 1, String(calls));
    A.signOut = orig;
  });
})().then(function () {
  /* --- Gate must not navigate mid-sign-out (#145): signed-out
   * dashboard normally redirects home, but while signingOut the
   * gate stays put so Clerk's teardown is not aborted by unload;
   * the wrapper then does the single replace("/"). --- */
  const dom = makeDom(["auth-area"]);
  dom.querySelectorAll = function () { return []; };
  dom.documentElement = { setAttribute: function () {} };
  let replaced = null;
  const Ui = loadUi(dom, { location: {
    hostname: "app.deletedproof.northforgelabs.dev", pathname: "/dashboard.html",
    search: "", href: "", replace: function (u) { replaced = u; },
  } });
  replaced = null; // boot-time unconfigured gate may have redirected
  const origState = A._state;
  A._state = function () { return { status: "signed-out", user: null, signingOut: true }; };
  Ui.applyAuthGate();
  check("gate: no redirect while signingOut", replaced === null, String(replaced));
  A._state = function () { return { status: "signed-out", user: null, signingOut: false }; };
  Ui.applyAuthGate();
  check("gate: signed-out dashboard returns home after sign-out completes", replaced === "/?auth=signin", String(replaced));
  A._state = origState;
}).then(function () { return testUiBundleLoads(); }).then(testProdGuard).then(function () {
  if (failed > 0) { console.log("\n" + failed + " auth-ui check(s) failed."); process.exit(1); }
  console.log("\nAll auth-ui checks passed.");
}).catch(function (e) {
  console.log("FAIL  UI bundle test threw: " + (e && e.stack || e));
  process.exit(1);
});
