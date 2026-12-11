/* Node test for web/pricing-ui.js — the billing-period rendering.
 * Run:  node web/pricing-ui.test.js   (exit 0 = pass)
 * Drives the real file in a vm sandbox with stubbed document/window
 * (same pattern as web/auth-ui.test.js). Covers: one-time cards keep
 * the real prices + checkout note; monthly/annual render the approved
 * subscription prices ($9/$19/$49, $90/$190/$490); the Bundle card
 * stays one-time in every view; no "unlimited" anywhere; switching
 * periods never stacks duplicate checkout notes; the launch note is
 * hidden outside the one-time view.
 */
const assert = require("node:assert");
const fs = require("node:fs");
const vm = require("node:vm");

const PRICING = [
  { id: "free", name: "Free", price: "$0", cadence: "forever", blurb: "Free.", features: ["25 captures"], cta: "Start free", checkout: null },
  { id: "starter", name: "Starter", price: "$9", cadence: "once", regular: "$19", blurb: "Starter.", features: ["250 captures"], cta: "Buy Starter", checkout: "starter" },
  { id: "pro", name: "Pro", price: "$19", cadence: "once", regular: "$29", blurb: "Pro.", features: ["2,500 captures"], cta: "Buy Pro", checkout: "pro", featured: true },
  { id: "studio", name: "Studio", price: "$49", cadence: "once", regular: "$99", blurb: "Studio.", features: ["25,000 captures"], cta: "Buy Studio", checkout: "studio" },
  { id: "bundle", name: "All-in Bundle", price: "$59", cadence: "once", regular: "$147", blurb: "Bundle.", features: ["Everything"], cta: "Buy Bundle", checkout: "bundle" },
  { id: "topup", name: "Text-fetch top-up", price: "$15", cadence: "500 credits", blurb: "Top-up.", features: ["500 credits"], cta: "Buy top-up", checkout: "topup" },
];

function makeEl() {
  const el = {
    innerHTML: "",
    hidden: false,
    _attrs: {},
    setAttribute(k, v) { this._attrs[k] = v; },
    getAttribute(k) { return this._attrs[k]; },
    after() {},
    remove() {},
  };
  return el;
}

const plansEl = makeEl();
const launchNoteEl = makeEl();
const chartBodyEl = makeEl();
let noteEl = null;
let notesCreated = 0;
let notesRemoved = 0;
const buttons = [];

const sandbox = {
  console,
  URLSearchParams,
  URL,
  location: { search: "", hostname: "develop.deletedproof.pages.dev" },
  sessionStorage: { getItem: () => null, setItem: () => {} },
  window: {},
  cfg: {
    PRICING,
    LAUNCH_NOTE: "Launch pricing.",
    FEATURE_CHART: [{ label: "Captures per search", values: { free: "25", starter: "250", pro: "2,500", studio: "25,000", bundle: "25,000" } }],
    SUBSCRIPTION_PRICING: {
      starter: { monthly: 9, annual: 90, monthly_label: "$9/mo", annual_label: "$90/yr", checkout_monthly: "starter_monthly", checkout_annual: "starter_annual" },
      pro: { monthly: 19, annual: 190, monthly_label: "$19/mo", annual_label: "$190/yr", checkout_monthly: "pro_monthly", checkout_annual: "pro_annual" },
      studio: { monthly: 49, annual: 490, monthly_label: "$49/mo", annual_label: "$490/yr", checkout_monthly: "studio_monthly", checkout_annual: "studio_annual" },
    },
    CHECKOUT: { provider: "stripe", links: { stripe: { starter: "https://buy.stripe.com/test-starter", pro: "https://buy.stripe.com/test-pro", studio: "https://buy.stripe.com/test-studio", bundle: "https://buy.stripe.com/test-bundle", topup: "https://buy.stripe.com/test-topup",
      starter_monthly: { test: "https://buy.stripe.com/test_starter_m", live: "REPLACE_STRIPE_LIVE_STARTER_MONTHLY" },
      starter_annual: { test: "https://buy.stripe.com/test_starter_a", live: "REPLACE_STRIPE_LIVE_STARTER_ANNUAL" },
      pro_monthly: { test: "https://buy.stripe.com/test_pro_m", live: "REPLACE_STRIPE_LIVE_PRO_MONTHLY" },
      pro_annual: { test: "https://buy.stripe.com/test_pro_a", live: "https://buy.stripe.com/live-pro-a" },
      studio_monthly: { test: "https://buy.stripe.com/test_studio_m", live: "REPLACE_STRIPE_LIVE_STUDIO_MONTHLY" },
      studio_annual: { test: "https://buy.stripe.com/test_studio_a", live: "REPLACE_STRIPE_LIVE_STUDIO_ANNUAL" } } } },
  },
  $: (id) => (id === "plans" ? plansEl : id === "launch-note" ? launchNoteEl : null),
  showDlg: () => {},
  document: {
    getElementById: (id) => {
      if (id === "checkout-note") return noteEl;
      return null;
    },
    createElement: () => {
      notesCreated += 1;
      noteEl = makeEl();
      noteEl.remove = () => { notesRemoved += 1; };
      return noteEl;
    },
    querySelector: (sel) => {
      if (sel === "#chart tbody") return chartBodyEl;
      return null;
    },
    querySelectorAll: (sel) => {
      if (sel === "[data-plan]" || sel === "[data-sub-plan]" || sel === "[data-period]") return buttons;
      return [];
    },
  },
};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(__dirname + "/pricing-ui.js", "utf-8"), sandbox);

const UI = sandbox.window.WS_PRICING_UI;
let passed = 0;
function check(label, actual, expected) {
  assert.deepStrictEqual(actual, expected, label);
  passed += 1;
}
function contains(label, haystack, needle) {
  assert.ok(haystack.includes(needle), `${label}: missing ${JSON.stringify(needle)}`);
  passed += 1;
}

// Load-time render: one-time packs.
contains("one-time renders $9", plansEl.innerHTML, "$9");
contains("one-time renders $59 bundle", plansEl.innerHTML, "$59");
contains("one-time launch note set", launchNoteEl.innerHTML, "Launch pricing.");
check("chart renders one row", chartBodyEl.innerHTML.includes("Captures per search"), true);

// Monthly subscription view.
UI.renderPeriod("monthly");
contains("monthly $9/mo", plansEl.innerHTML, "$9");
contains("monthly $19/mo", plansEl.innerHTML, "$19");
contains("monthly $49/mo", plansEl.innerHTML, "$49");
contains("monthly cadence", plansEl.innerHTML, "per month");
contains("monthly bundle once", plansEl.innerHTML, "once");
contains("monthly preview note says test checkout", noteEl.innerHTML, "test</b> checkout");
check("monthly hides launch note", launchNoteEl.hidden, true);
check("no unlimited in monthly view", plansEl.innerHTML.toLowerCase().includes("unlimited"), false);
check("monthly Studio reports finite", plansEl.innerHTML.includes("10 per month"), true);

// Annual subscription view.
UI.renderPeriod("annual");
contains("annual $90/yr", plansEl.innerHTML, "$90");
contains("annual $190/yr", plansEl.innerHTML, "$190");
contains("annual $490/yr", plansEl.innerHTML, "$490");
contains("annual two months free", plansEl.innerHTML, "Two months free");
check("no unlimited in annual view", plansEl.innerHTML.toLowerCase().includes("unlimited"), false);

// Back to one-time: single checkout note, launch note visible again.
UI.renderPeriod("onetime");
contains("one-time again renders $15 top-up", plansEl.innerHTML, "$15");
check("one-time shows launch note", launchNoteEl.hidden, false);
// 4 renders (load + monthly + annual + onetime) create 4 notes and
// remove the 3 superseded ones — switching periods never stacks them.
check("notes created once per render", notesCreated >= 4, true);
check("superseded notes removed", notesRemoved, notesCreated - 1);
check("checkout note element exists", noteEl !== null, true);

// SUBSCRIPTION cards are built from cfg.SUBSCRIPTION_PRICING.
check("subscription monthly starter price", UI.SUBSCRIPTION.monthly[1].price, "$9");
check("subscription annual pro price", UI.SUBSCRIPTION.annual[2].price, "$190");
check("monthly card checkout key", UI.subCards("monthly")[2].checkout, "pro_monthly");
check("annual card checkout key", UI.subCards("annual")[3].checkout, "studio_annual");

// Host-based link selection: preview/localhost = test, prod = live,
// unknown host = live (safe direction).
check("pages.dev is test host", UI.hostClass("develop.deletedproof.pages.dev"), "test");
check("localhost is test host", UI.hostClass("localhost"), "test");
check("prod apex is live host", UI.hostClass("deletedproof.northforgelabs.dev"), "live");
check("prod subdomain is live host", UI.hostClass("app.deletedproof.northforgelabs.dev"), "live");
check("unknown host is live host", UI.hostClass("example.com"), "live");
check("preview resolves test link",
  UI.resolveCheckoutLink("pro_monthly", "develop.deletedproof.pages.dev"),
  "https://buy.stripe.com/test_pro_m");
check("prod placeholder resolves null (button disabled)",
  UI.resolveCheckoutLink("pro_monthly", "deletedproof.northforgelabs.dev"), null);
check("prod real live link resolves",
  UI.resolveCheckoutLink("pro_annual", "deletedproof.northforgelabs.dev"),
  "https://buy.stripe.com/live-pro-a");
check("one-time string link host-independent",
  UI.resolveCheckoutLink("starter", "deletedproof.northforgelabs.dev"),
  "https://buy.stripe.com/test-starter");

// client_reference_id: appended only when signed in.
check("signed out: link unchanged",
  UI.appendClientReference("https://buy.stripe.com/test_pro_m"),
  "https://buy.stripe.com/test_pro_m");
sandbox.window.WS_AUTH = { _state: () => ({ user: { id: "user_abc123" } }) };
check("signed in: client_reference_id appended",
  UI.checkoutUrl("pro_monthly", "develop.deletedproof.pages.dev"),
  "https://buy.stripe.com/test_pro_m?client_reference_id=user_abc123");
check("signed in: one-time link also gets it",
  UI.checkoutUrl("bundle", "deletedproof.northforgelabs.dev"),
  "https://buy.stripe.com/test-bundle?client_reference_id=user_abc123");
delete sandbox.window.WS_AUTH;
check("signed out: requireSignIn blocks checkout", UI.requireSignIn(), false);
sandbox.window.WS_AUTH = { _state: () => ({ user: { id: "user_abc123" } }) };
check("signed in: requireSignIn allows checkout", UI.requireSignIn(), true);
delete sandbox.window.WS_AUTH;

// Prod host render: placeholder sub buttons disabled + coming soon,
// bundle (real link) stays enabled.
sandbox.location.hostname = "deletedproof.northforgelabs.dev";
UI.renderPeriod("monthly");
contains("prod sub button coming soon", plansEl.innerHTML, "Subscribe — coming soon");
contains("prod sub button disabled", plansEl.innerHTML, "disabled");
contains("prod note honest", noteEl.innerHTML, "coming soon");
// With real live links (as in config.js CHECKOUT.live) prod buttons
// enable and the note switches to secure-checkout copy.
sandbox.cfg.CHECKOUT.links.stripe.pro_monthly.live = "https://buy.stripe.com/live-pro-m";
UI.renderPeriod("monthly");
contains("prod live subscribe cta", plansEl.innerHTML, "Subscribe — $19/mo");
contains("prod live note", noteEl.innerHTML, "Secure subscription checkout");
sandbox.location.hostname = "develop.deletedproof.pages.dev";
UI.renderPeriod("monthly");
check("preview sub buttons enabled", plansEl.innerHTML.includes("coming soon"), false);
contains("preview subscribe cta", plansEl.innerHTML, "Subscribe — $19/mo");

// Trial/sample pass strip (#34): placeholder links disable the paid
// pass buttons with a coming-soon label; the free trial button
// stays enabled and prompts sign-in when signed out.
check("pass sample key", UI.PASS_BUTTONS.sample.checkout, "sample");
check("pass week_pro key", UI.PASS_BUTTONS.week_pro.checkout, "week_pro");
check("pass placeholder resolves null",
  UI.resolveCheckoutLink("sample", "develop.deletedproof.pages.dev"), null);
const passBtns = ["trial", "sample", "taster", "week_pro"].map((kind) => ({
  dataset: { pass: kind }, disabled: false, textContent: "", title: "", onclick: null,
}));
const origQSA = sandbox.document.querySelectorAll;
sandbox.document.querySelectorAll = (sel) =>
  sel === "[data-pass]" ? passBtns : origQSA(sel);
UI.wireTrialStrip();
check("trial button enabled", passBtns[0].disabled, false);
check("trial button wired", typeof passBtns[0].onclick, "function");
check("sample button disabled on placeholder", passBtns[1].disabled, true);
contains("sample button coming soon", passBtns[1].textContent, "coming soon");
contains("sample button keeps price", passBtns[1].textContent, "$0.50");
check("week_pro button disabled on placeholder", passBtns[3].disabled, true);
// Real test link in config: button enables and opens checkout.
sandbox.cfg.CHECKOUT.links.stripe.sample =
  { test: "https://buy.stripe.com/test_sample", live: "REPLACE_STRIPE_LIVE_SAMPLE" };
passBtns[1].disabled = false; passBtns[1].textContent = "";
UI.wireTrialStrip();
check("sample enabled with test link on preview", passBtns[1].disabled, false);
check("sample click wired", typeof passBtns[1].onclick, "function");
sandbox.document.querySelectorAll = origQSA;

console.log(`\nAll ${passed} pricing-ui checks passed.`);
