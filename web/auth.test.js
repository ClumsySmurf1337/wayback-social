/* Node tests for web/auth.js — pure logic + stubbed fetch.
 * Run: node web/auth.test.js  (no deps, no browser, no Clerk account).
 * The Clerk SDK itself is never loaded here; _setClerk injects a fake.
 */
"use strict";
const A = require("./auth.js");

let passed = 0;
let failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log("PASS  " + name); }
  else { failed++; console.log("FAIL  " + name + (extra ? "  ->  " + extra : "")); }
}
function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

function fakeStore(initial) {
  const m = Object.assign({}, initial || {});
  return {
    get: (k) => (k in m ? m[k] : null),
    set: (k, v) => { m[k] = v; },
    remove: (k) => { delete m[k]; },
    _m: m,
  };
}

/* --- tier ranking --- */
check("higherTier pro beats starter", A.higherTier("pro", "starter") === "pro");
check("higherTier starter loses to studio", A.higherTier("starter", "studio") === "studio");
check("higherTier bundle == studio", A.higherTier("bundle", "studio") === "studio");
check("higherTier free vs free", A.higherTier("free", "free") === "free");
check("higherTier unknown treated as free", A.higherTier("pro", "nope") === "pro");
check("higherTier case-insensitive", A.higherTier("PRO", "starter") === "pro");

/* --- publishable key resolution --- */
check("placeholder key -> null", A.resolvePublishableKey({ CLERK: { publishable_key: "pk_test_REPLACE_CLERK_PUBLISHABLE_KEY", enabled: true } }) === null);
check("enabled:false -> null", A.resolvePublishableKey({ CLERK: { publishable_key: "pk_test_abc123", enabled: false } }) === null);
check("missing config -> null", A.resolvePublishableKey({}) === null);
check("missing CLERK block -> null", A.resolvePublishableKey(null) === null);
check("real key resolves", A.resolvePublishableKey({ CLERK: { publishable_key: "pk_test_abc123" } }) === "pk_test_abc123");

async function main() {
  /* --- effectiveTier: licence vs linked, signed in vs out --- */
  const store = fakeStore({ ws_licence_tier: "pro" });
  A._setStore(store);
  check("signed out: licence tier wins", A.effectiveTier() === "pro");
  check("licenceTier reads store", A.licenceTier() === "pro");
  check("linkedTier null when unset", A.linkedTier() === null);
  check("not signed in initially", A.isSignedIn() === false);

  // Fake a signed-in Clerk user (no SDK, no network).
  let signOutOpts = null;
  A._setClerk({ user: { id: "user_123", firstName: "Jo", primaryEmailAddress: { emailAddress: "jo@example.com" } }, session: null, addListener: () => {}, signOut: async (opts) => { signOutOpts = opts; } });
  check("signed in after fake clerk", A.isSignedIn() === true);
  check("user label is first name", A.userLabel() === "Jo");
  check("signed in, no link yet: licence tier still wins", A.effectiveTier() === "pro");
  store.set("ws_linked_tier", "studio");
  check("signed in + linked studio beats licence pro", A.effectiveTier() === "studio");
  store.set("ws_licence_tier", "studio");
  store.set("ws_linked_tier", "free");
  check("signed in + linked free does not downgrade licence studio", A.effectiveTier() === "studio");
  store.set("ws_licence_tier", "free");
  store.set("ws_linked_tier", "pro");
  check("signed in + linked pro beats licence free", A.effectiveTier() === "pro");
  await A.signOut();
  check("after sign out: back to licence tier", A.effectiveTier() === "free");
  check("after sign out: linked tier cleared", A.linkedTier() === null);
  check("after sign out: not signed in", A.isSignedIn() === false);
  check("sign out passes NO redirectUrl (Clerk must not navigate mid-teardown, #145)",
    !signOutOpts || signOutOpts.redirectUrl === undefined, JSON.stringify(signOutOpts));
  check("sign out stamps hint 0", store.get("ws_auth_hint") === "0");

  /* --- fetchLinkedTier with stubbed fetch --- */
  A._setClerk({ user: { id: "user_123", firstName: "Jo" }, session: { getToken: async () => "tok_abc" }, addListener: () => {} });
  const store2 = fakeStore({ ws_licence_tier: "free" });
  A._setStore(store2);
  let lastReq = null;
  const stubFetch = async (url, opts) => {
    lastReq = { url, opts };
    return { ok: true, json: async () => ({ linked: true, tier: "pro", email: "jo@example.com" }) };
  };
  const linked = await A.fetchLinkedTier(stubFetch);
  check("fetchLinkedTier returns linked pro", eq(linked, { linked: true, tier: "pro", email: "jo@example.com" }), JSON.stringify(linked));
  check("fetchLinkedTier sends Bearer token", lastReq.opts.headers.Authorization === "Bearer tok_abc");
  check("fetchLinkedTier caches tier", store2.get("ws_linked_tier") === "pro");
  check("fetchLinkedTier caches email", store2.get("ws_linked_email") === "jo@example.com");
  check("effectiveTier now pro from link", A.effectiveTier() === "pro");

  const stubFetchUnlinked = async () => ({ ok: true, json: async () => ({ linked: false, tier: null }) });
  const unlinked = await A.fetchLinkedTier(stubFetchUnlinked);
  check("fetchLinkedTier unlinked clears cache", unlinked.linked === false && store2.get("ws_linked_tier") === null);

  const stubFetch401 = async () => ({ ok: false, status: 401, json: async () => ({ error: "session not valid" }) });
  const bad = await A.fetchLinkedTier(stubFetch401);
  check("fetchLinkedTier 401 -> unlinked, no throw", bad.linked === false);

  /* --- linkLicence with stubbed fetch (no WAYBACK_LICENCE in Node) --- */
  A._setClerk({ user: { id: "user_123" }, session: { getToken: async () => "tok_xyz" }, addListener: () => {} });
  const store3 = fakeStore({ ws_licence_tier: "free" });
  A._setStore(store3);
  let postBody = null;
  const stubPost = async (url, opts) => {
    postBody = JSON.parse(opts.body);
    return { ok: true, json: async () => ({ ok: true, linked: true, tier: "starter", email: "jo@example.com" }) };
  };
  const res = await A.linkLicence("DP1-STARTER-AAAAAAAAAAAAAAAA-01234567", stubPost);
  check("linkLicence ok", res.ok === true && res.tier === "starter", JSON.stringify(res));
  check("linkLicence posts the key", postBody.licence_key === "DP1-STARTER-AAAAAAAAAAAAAAAA-01234567");
  check("linkLicence caches tier", store3.get("ws_linked_tier") === "starter");
  check("linkLicence caches email", store3.get("ws_linked_email") === "jo@example.com");

  const stubPostErr = async () => ({ ok: false, status: 400, json: async () => ({ error: "Invalid key: checksum mismatch" }) });
  const resErr = await A.linkLicence("DP1-STARTER-AAAAAAAAAAAAAAAA-01234567", stubPostErr);
  check("linkLicence server error surfaces", resErr.ok === false && /checksum/.test(resErr.error), JSON.stringify(resErr));

  const empty = await A.linkLicence("   ", stubPost);
  check("linkLicence empty key rejected without fetch", empty.ok === false && /Paste/.test(empty.error));

  A._setClerk({ user: null, session: null, addListener: () => {} });
  const noSession = await A.linkLicence("DP1-STARTER-AAAAAAAAAAAAAAAA-01234567", stubPost);
  check("linkLicence without session rejected", noSession.ok === false && /Sign in/.test(noSession.error));

  /* --- subscription state from /api/link-licence --- */
  A._setClerk({ user: { id: "user_123" }, session: { getToken: async () => "tok_xyz" }, addListener: () => {} });
  const store4 = fakeStore({ ws_licence_tier: "free" });
  A._setStore(store4);
  const sub = { tier: "pro", status: "active", billing_period: "month",
                current_period_end: Math.floor(Date.now() / 1000) + 86400,
                cancel_at_period_end: false };
  const stubSub = async () => ({ ok: true, json: async () => ({ linked: false, tier: null, email: "jo@example.com", subscription: sub }) });
  const subRes = await A.fetchLinkedTier(stubSub);
  check("subscription-only account kept", subRes.subscription && subRes.subscription.tier === "pro");
  check("subscription cached", A.subscription() && A.subscription().status === "active");
  check("effectiveTier from subscription", A.effectiveTier() === "pro");

  const stubNoSub = async () => ({ ok: true, json: async () => ({ linked: true, tier: "starter", email: "jo@example.com" }) });
  await A.fetchLinkedTier(stubNoSub);
  check("no subscription in response clears cache", A.subscription() === null);
  check("effectiveTier back to linked starter", A.effectiveTier() === "starter");

  store4.set("ws_subscription", JSON.stringify({ tier: "studio", status: "canceled",
    current_period_end: Math.floor(Date.now() / 1000) - 3600 }));
  check("canceled + period ended: no sub tier", A.subscriptionTier() === null);
  store4.set("ws_subscription", JSON.stringify({ tier: "studio", status: "canceled",
    current_period_end: Math.floor(Date.now() / 1000) + 3600 }));
  check("canceled + period running: sub tier kept", A.subscriptionTier() === "studio");
  check("effectiveTier max(linked, sub)", A.effectiveTier() === "studio");
  store4.set("ws_subscription", JSON.stringify({ tier: "pro", status: "past_due",
    current_period_end: Math.floor(Date.now() / 1000) - 86400,
    grace_until: Math.floor(Date.now() / 1000) + 6 * 86400 }));
  check("past_due inside grace: sub tier kept", A.subscriptionTier() === "pro");
  store4.set("ws_subscription", JSON.stringify({ tier: "pro", status: "past_due",
    current_period_end: Math.floor(Date.now() / 1000) - 8 * 86400,
    grace_until: Math.floor(Date.now() / 1000) - 86400 }));
  check("past_due grace over: no sub tier", A.subscriptionTier() === null);
  store4.set("ws_subscription", JSON.stringify({ tier: "pro", status: "unpaid",
    current_period_end: Math.floor(Date.now() / 1000) + 86400 }));
  check("unpaid: no sub tier", A.subscriptionTier() === null);

  await A.signOut();
  check("sign out clears subscription", A.subscription() === null);

  /* --- pass state from /api/link-licence (pass-only account) --- */
  A._setClerk({ user: { id: "user_123" }, session: { getToken: async () => "tok_xyz" }, addListener: () => {} });
  const store5 = fakeStore({ ws_licence_tier: "free" });
  A._setStore(store5);
  const livePass = { kind: "week_pro", tier: "pro", status: "active",
                     starts_at: Math.floor(Date.now() / 1000) - 3600,
                     expires_at: Math.floor(Date.now() / 1000) + 6 * 86400,
                     reports_included: 1, reports_used: 0, reports_remaining: 1 };
  const stubPass = async () => ({ ok: true, json: async () => ({
    linked: false, tier: null, email: "jo@example.com",
    effective_tier: "pro", subscription: null, pass: livePass }) });
  const passRes = await A.fetchLinkedTier(stubPass);
  check("pass-only account kept (cache not cleared)",
    passRes.pass && passRes.pass.kind === "week_pro" && store5.get("ws_pass") !== null);
  check("pass cached", A.pass() && A.pass().tier === "pro");
  check("effectiveTier from pass", A.effectiveTier() === "pro");
  check("pass-only: no linked tier cached", A.linkedTier() === null);

  const stubNoPass = async () => ({ ok: true, json: async () => ({
    linked: true, tier: "starter", email: "jo@example.com", pass: null }) });
  await A.fetchLinkedTier(stubNoPass);
  check("no pass in response clears pass cache", A.pass() === null);
  check("effectiveTier back to linked starter", A.effectiveTier() === "starter");

  store5.set("ws_pass", JSON.stringify({ ...livePass,
    expires_at: Math.floor(Date.now() / 1000) - 60 }));
  check("expired cached pass grants no tier", A.passTier() === null);
  check("effectiveTier ignores expired pass", A.effectiveTier() === "starter");
  store5.set("ws_pass", JSON.stringify({ ...livePass, status: "revoked" }));
  check("revoked cached pass grants no tier", A.passTier() === null);

  await A.signOut();
  check("sign out clears pass", A.pass() === null);

  /* --- sign-out race (#145): Clerk listener events mid-teardown
   * must not flip state, resurrect the hint, or notify (the gate
   * navigated on that notify and could abort Clerk's teardown,
   * bouncing home -> dashboard still signed in). --- */
  const store6 = fakeStore({ ws_licence_tier: "free", ws_auth_hint: "1" });
  A._setStore(store6);
  let notifyCount = 0;
  A._onChange(function () { notifyCount++; });
  const raceClerk = {
    user: { id: "user_123", firstName: "Jo" }, session: null,
    addListener: () => {},
    signOut: async function () {
      // Clerk emits while teardown is in flight: first still
      // signed-in-looking, then signed-out. Both must be ignored.
      A._syncUser();
      check("race: mid-sign-out sync does not notify", notifyCount === 0, String(notifyCount));
      check("race: signingOut flag set mid-teardown", A._state().signingOut === true);
      raceClerk.user = null;
      A._syncUser();
      check("race: signed-out event mid-teardown does not notify", notifyCount === 0, String(notifyCount));
    },
  };
  A._setClerk(raceClerk);
  await new Promise((r) => setImmediate(r)); // drain _setClerk's async notify
  notifyCount = 0; // count only sign-out notifies from here
  store6.set("ws_auth_hint", "1");
  const p1 = A.signOut();
  const p2 = A.signOut();
  check("race: double signOut is one teardown", p1 === p2);
  await p1;
  check("race: exactly one final notify", notifyCount === 1, String(notifyCount));
  check("race: hint 0 after sign out", store6.get("ws_auth_hint") === "0");
  check("race: signed out after", A.isSignedIn() === false && A._state().signingOut === false);

  console.log(failed === 0 ? "\nAll auth checks passed." : `\n${failed} auth check(s) FAILED.`);
  process.exit(failed === 0 ? 0 : 1);
}
main().catch((e) => { console.error("auth test crashed:", e); process.exit(1); });
