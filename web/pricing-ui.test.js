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
  location: { search: "" },
  sessionStorage: { getItem: () => null, setItem: () => {} },
  window: {},
  cfg: {
    PRICING,
    LAUNCH_NOTE: "Launch pricing.",
    FEATURE_CHART: [{ label: "Captures per search", values: { free: "25", starter: "250", pro: "2,500", studio: "25,000", bundle: "25,000" } }],
    CHECKOUT: { provider: "stripe", links: { stripe: { starter: "https://buy.stripe.com/test-starter", pro: "https://buy.stripe.com/test-pro", studio: "https://buy.stripe.com/test-studio", bundle: "https://buy.stripe.com/test-bundle", topup: "https://buy.stripe.com/test-topup" } } },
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
contains("monthly trial note mentions #33", noteEl.innerHTML, "#33");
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
check("notes created once per render", notesCreated, 4);
check("superseded notes removed", notesRemoved, 3);
check("checkout note element exists", noteEl !== null, true);

// SUBSCRIPTION data is exposed for the #33 build to move to config.
check("subscription monthly starter price", UI.SUBSCRIPTION.monthly[1].price, "$9");
check("subscription annual pro price", UI.SUBSCRIPTION.annual[2].price, "$190");

console.log(`\nAll ${passed} pricing-ui checks passed.`);
