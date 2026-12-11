/* Node test — dashboard credits display (issue #32).
 * web/credits-ui.js against stubbed DOM + WS_AUTH + fetch.
 * Run:  node web/credits-ui.test.js
 */
"use strict";

let failures = 0;
let checks = 0;
function check(label, actual, expected) {
  checks += 1;
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures += 1;
  console.log((ok ? "PASS" : "FAIL") + "  " + label + "  ->  " + JSON.stringify(actual) +
    (ok ? "" : "  (expected " + JSON.stringify(expected) + ")"));
}
function checkHas(label, haystack, needle) {
  checks += 1;
  const ok = String(haystack || "").includes(needle);
  if (!ok) failures += 1;
  console.log((ok ? "PASS" : "FAIL") + "  " + label + "  ->  contains " + JSON.stringify(needle) +
    (ok ? "" : "  (in " + JSON.stringify(String(haystack || "").slice(0, 200)) + ")"));
}

function makeEl() {
  return {
    textContent: "", innerHTML: "", hidden: false, value: "",
    appendChild(child) { (this._children = this._children || []).push(child); return child; },
    _children: [],
  };
}

// Fresh module + globals per test: the module auto-refreshes on
// load, so globals must be set before requiring it.
function freshCtx({ token, fetchImpl, metadataBalance, mountId, config, search } = {}) {
  delete require.cache[require.resolve("./credits-ui.js")];
  const els = {};
  if (mountId) els[mountId] = makeEl();
  els.usage = makeEl();
  els["account-card"] = makeEl();
  const created = [];
  global.document = {
    readyState: "complete",
    // Also finds elements created by the module itself (a real
    // getElementById sees them once appended — the second refresh
    // must reuse the stat div, not append another).
    getElementById: (id) => els[id] || created.find((el) => el.id === id) || null,
    createElement: (tag) => { const el = makeEl(); el._tag = tag; created.push(el); return el; },
    addEventListener: () => {},
  };
  global.window = {
    WS_AUTH: {
      getSessionToken: async () => (token === undefined ? "tok_test" : token),
      _getClerk: () => ({
        user: { publicMetadata: { credits_balance: metadataBalance ?? null } },
      }),
    },
    WAYBACK_SOCIAL_CONFIG: config || {
      CHECKOUT: {
        provider: "stripe",
        links: { stripe: { topup: "https://buy.stripe.com/bJe7sLdxW4RF02Ae2E3sI02" } },
      },
    },
  };
  global.location = { search: search || "" };
  const fetchCalls = [];
  global.fetch = fetchImpl || (async (url, opts) => {
    fetchCalls.push({ url, opts });
    return { ok: true, status: 200, json: async () => ({ balance: 380, metadata_in_sync: true }) };
  });
  const mod = require("./credits-ui.js");
  return { mod, els, created, fetchCalls };
}

(async () => {
  // 1. Server balance renders on the dedicated mount, with the
  //    top-up link from the active checkout provider.
  {
    const { mod, els } = freshCtx({ mountId: "credits-balance" });
    await mod.refresh();
    checkHas("server balance renders the number", els["credits-balance"].innerHTML, "380");
    checkHas("server balance says never expire", els["credits-balance"].innerHTML, "never expire");
    checkHas("server balance links the top-up", els["credits-balance"].innerHTML,
      "https://buy.stripe.com/bJe7sLdxW4RF02Ae2E3sI02");
  }
  // 2. Server unreachable -> the Clerk metadata mirror is shown,
  //    labelled as a profile copy.
  {
    const { mod, els } = freshCtx({
      mountId: "credits-balance",
      metadataBalance: 250,
      fetchImpl: async () => { throw new Error("offline"); },
    });
    await mod.refresh();
    checkHas("metadata fallback renders the mirror", els["credits-balance"].innerHTML, "250");
    checkHas("metadata fallback is labelled", els["credits-balance"].innerHTML, "from your profile");
  }
  // 3. Signed out -> nothing is rendered (credits live on the
  //    account); the mount stays empty rather than inventing 0.
  {
    const { mod, els } = freshCtx({ mountId: "credits-balance", token: null });
    await mod.refresh();
    check("signed out renders nothing", els["credits-balance"].innerHTML, "");
  }
  // 4. No dedicated mount -> a stat is appended to #usage.
  {
    const { mod, els } = freshCtx({});
    await mod.refresh();
    check("falls back to #usage", els.usage._children.length, 1);
    checkHas("usage stat shows the balance", els.usage._children[0].innerHTML, "380");
  }
  // 5. Placeholder top-up link -> pricing.html, never a dead link.
  {
    const { mod } = freshCtx({
      mountId: "credits-balance",
      config: {
        CHECKOUT: {
          provider: "paddle",
          links: { paddle: { topup: "https://checkout.paddle.com/REPLACE_PADDLE_TOPUP" } },
        },
      },
    });
    check("placeholder top-up falls back to pricing", mod._topupUrl(), "pricing.html");
  }
  // 6. ?checkout= override picks that provider's top-up link.
  {
    const { mod } = freshCtx({
      mountId: "credits-balance",
      search: "?checkout=gumroad",
      config: {
        CHECKOUT: {
          provider: "stripe",
          links: {
            stripe: { topup: "https://buy.stripe.com/bJe7sLdxW4RF02Ae2E3sI02" },
            gumroad: { topup: "https://gumroad.com/l/REPLACE_GUMROAD_TOPUP" },
          },
        },
      },
    });
    // Gumroad's link is a placeholder, so it still falls back.
    check("?checkout=gumroad with placeholder falls back", mod._topupUrl(), "pricing.html");
  }

  console.log(`\n${checks - failures}/${checks} checks passed`);
  process.exit(failures ? 1 : 0);
})();
