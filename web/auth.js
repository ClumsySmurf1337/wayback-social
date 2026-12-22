/* wayback-social — Clerk auth, core (Phase 2, issue #6).
 *
 * The tier/account logic: which tier gates paid features, the
 * signed-in state, linking a licence key to an account. The Clerk
 * SDK loading and the sign-in UI live in auth-ui.js, which augments
 * this module (window.WS_AUTH) in the browser. Splitting keeps both
 * files under the ~300-line ceiling.
 *
 * Auth is OPTIONAL. Free search works signed out; paid features work
 * with EITHER a licence key OR a signed-in account that has a licence
 * linked (POST /api/link-licence). effectiveTier() is the higher of
 * the two — console.js delegates currentTier() to it.
 *
 * Works in the browser (window.WS_AUTH) and in Node
 * (module.exports) — tested by web/auth.test.js. All DOM access is
 * guarded so requiring this file in Node never touches document.
 */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory();
  } else {
    root.WS_AUTH = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var PLACEHOLDER = "pk_test_REPLACE_CLERK_PUBLISHABLE_KEY";
  var LINKED_TIER_KEY = "ws_linked_tier";
  var LINKED_EMAIL_KEY = "ws_linked_email";
  var SUBSCRIPTION_KEY = "ws_subscription";
  var PASS_KEY = "ws_pass";
  var SEAT_KEY = "ws_seat";
  var LICENCE_TIER_KEY = "ws_licence_tier";
  var TIER_RANK = { free: 0, starter: 1, pro: 2, studio: 3, bundle: 3 };

  /* Injectable store (localStorage in the browser, a plain object in
   * tests) and fetch (global fetch in the browser, a stub in tests). */
  var store = null;
  var fetchImpl = null;
  function getStore() {
    if (store) return store;
    try {
      if (typeof localStorage !== "undefined") {
        return {
          get: function (k) { return localStorage.getItem(k); },
          set: function (k, v) { localStorage.setItem(k, v); },
          remove: function (k) { localStorage.removeItem(k); },
        };
      }
    } catch (e) {}
    var mem = {};
    return {
      get: function (k) { return k in mem ? mem[k] : null; },
      set: function (k, v) { mem[k] = v; },
      remove: function (k) { delete mem[k]; },
    };
  }
  function getFetch() {
    if (fetchImpl) return fetchImpl;
    if (typeof fetch !== "undefined") return fetch;
    throw new Error("fetch is not available");
  }

  var clerk = null;
  var state = { status: "loading", user: null }; // unknown until Clerk reports — never flash "Not signed in"
  var changeListeners = []; // auth-ui.js + dashboard both listen
  /* True from signOut() entry until Clerk has finished AND the
   * final signed-out notify has run. While true: Clerk listener
   * events are ignored (a stale user must not resurrect the hint)
   * and auth-ui's gate must not navigate (see signOut). */
  var signingOut = false;
  var signOutPromise = null;

  function higherTier(a, b) {
    var an = (a || "free").toLowerCase(), bn = (b || "free").toLowerCase();
    var ra = TIER_RANK[an] || 0, rb = TIER_RANK[bn] || 0;
    if (ra > rb) return an;
    if (rb > ra) return bn;
    /* Equal rank (bundle == studio caps): prefer the canonical tier
     * name so the badge/label stays consistent. */
    if (an === "bundle") return bn;
    return an;
  }

  function resolvePublishableKey(cfg) {
    if (!cfg || !cfg.CLERK) return null;
    if (cfg.CLERK.enabled === false) return null;
    var k = cfg.CLERK.publishable_key || "";
    if (!k || k.indexOf("REPLACE") >= 0) return null;
    return k;
  }

  function licenceTier() {
    // #139: a stale demo-key tier never counts as a paid plan.
    try {
      if (getStore().get("ws_licence_demo") === "1") return "free";
      return getStore().get(LICENCE_TIER_KEY) || "free";
    } catch (e) { return "free"; }
  }
  function linkedTier() {
    try { return getStore().get(LINKED_TIER_KEY) || null; } catch (e) { return null; }
  }
  function linkedEmail() {
    try { return getStore().get(LINKED_EMAIL_KEY) || null; } catch (e) { return null; }
  }
  function isSignedIn() { return !!state.user; }

  /* Subscription state cached from /api/link-licence (when the
   * server returns it): {tier, status, billing_period,
   * current_period_end, cancel_at_period_end, grace_until}.
   * Null until the backend sends it — display code tolerates
   * absence. Server remains the entitlement authority. */
  function subscription() {
    try {
      var raw = getStore().get(SUBSCRIPTION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function subscriptionTier() {
    var sub = subscription();
    if (!sub || !sub.tier) return null;
    var status = String(sub.status || "").toLowerCase();
    if (status === "active" || status === "trialing") return sub.tier;
    // past_due entitles only inside the grace window (server rule:
    // later of period end / grace_until) — a stale cache must not
    // keep paid caps forever after a failed payment.
    if (status === "past_due" || status === "canceled" || status === "cancelled") {
      var ends = [sub.current_period_end, status === "past_due" ? sub.grace_until : null]
        .map(function (v) { return typeof v === "number" ? v * 1000 : Date.parse(v); })
        .filter(function (v) { return v && !isNaN(v); });
      if (ends.length && Math.max.apply(null, ends) > Date.now()) return sub.tier;
    }
    return null;
  }
  /* Pass state cached from /api/link-licence: {kind, tier,
   * starts_at, expires_at, reports_included, reports_used,
   * reports_remaining, status}. Null when no live pass. Expiry is
   * re-checked here so a stale cache never gates paid features
   * after the pass lapses; the server stays the authority. */
  function pass() {
    try {
      var raw = getStore().get(PASS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function passTier() {
    var p = pass();
    if (!p || !p.tier || p.status !== "active") return null;
    var end = typeof p.expires_at === "number"
      ? p.expires_at * 1000 : Date.parse(p.expires_at);
    if (!end || end <= Date.now()) return null;
    var start = typeof p.starts_at === "number"
      ? p.starts_at * 1000 : Date.parse(p.starts_at);
    if (start && start > Date.now()) return null;
    return p.tier;
  }
  /* Seat state cached from /api/link-licence: invited onto a
   * Studio owner's pool. Server re-checks owner entitlement on
   * every proxy request; this cache only drives UI caps. */
  function seat() {
    try {
      var raw = getStore().get(SEAT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function seatTier() {
    var st = seat();
    return st && st.tier ? st.tier : null;
  }
  function clearAccountCache() {
    try {
      getStore().remove(LINKED_TIER_KEY);
      getStore().remove(LINKED_EMAIL_KEY);
      getStore().remove(SUBSCRIPTION_KEY);
      getStore().remove(PASS_KEY);
      getStore().remove(SEAT_KEY);
    } catch (e) {}
  }

  /* The tier that gates paid features: the higher of the licence-key
   * tier and the linked-account tier (linked tier counts only while
   * signed in). Free search never needs either. */
  function effectiveTier() {
    var lt = licenceTier();
    if (isSignedIn()) {
      var linked = linkedTier();
      if (linked) lt = higherTier(lt, linked);
      var sub = subscriptionTier();
      if (sub) lt = higherTier(lt, sub);
      var ps = passTier();
      if (ps) lt = higherTier(lt, ps);
      var st2 = seatTier();
      if (st2) lt = higherTier(lt, st2);
    }
    return lt;
  }

  function userLabel() {
    if (!state.user) return null;
    return state.user.firstName ||
      state.user.fullName ||
      state.user.primaryEmailAddress ||
      (state.user.emailAddresses && state.user.emailAddresses[0] &&
        state.user.emailAddresses[0].emailAddress) ||
      "Signed in";
  }

  function notifyChange() {
    changeListeners.forEach(function (fn) { try { fn(); } catch (e) {} });
  }

  /* Called by auth-ui.js whenever Clerk reports a user change (and by
   * tests with a fake clerk object). Pulls the linked licence tier
   * for the account; a failure leaves the licence-key tier in force. */
  function syncUserFromClerk() {
    /* Mid-sign-out Clerk emits listener events while its session
     * teardown is still in flight. Acting on them flipped state
     * signed-out early, and auth-ui's gate then navigated home —
     * unloading the page could abort Clerk's own sign-out request,
     * so home rehydrated the still-valid session and bounced back
     * to /dashboard signed in (live 2026-12-17, main + app hosts,
     * issue #145). Ignore events until signOut() itself finishes;
     * it publishes the one final signed-out state. */
    if (signingOut) return;
    var u = (clerk && clerk.user) || null;
    state.user = u ? {
      id: u.id,
      firstName: u.firstName || null,
      fullName: u.fullName || null,
      primaryEmailAddress: (u.primaryEmailAddress && u.primaryEmailAddress.emailAddress) || null,
      emailAddresses: (u.emailAddresses || []).map(function (e) { return { emailAddress: e.emailAddress }; }),
    } : null;
    state.status = state.user ? "signed-in" : "signed-out";
    try { getStore().set("ws_auth_hint", state.user ? "1" : "0"); } catch (e) {}
    if (state.user) {
      var uid = state.user.id;
      fetchLinkedTier().then(function () {
        if (state.user && state.user.id === uid) notifyChange();
      }).catch(function () {});
    } else {
      clearAccountCache();
    }
    notifyChange();
  }

  function signOut() {
    if (signOutPromise) return signOutPromise; // double-click: one teardown
    signingOut = true;
    signOutPromise = (async function () {
      /* NO redirectUrl: with it Clerk navigates itself, racing
       * auth-ui's gate redirect (dashboard signed-out -> "/") and
       * the wrapper's own navigation. Three competing navigations
       * while Clerk's session teardown was in flight could unload
       * the page before the session was destroyed — home then
       * rehydrated signed-in and the gate bounced back to
       * /dashboard (live 2026-12-17, main + app, issue #145;
       * legal happened to win the race). Clerk's custom-flow
       * pattern is await signOut(), then navigate ourselves —
       * auth-ui.js does exactly one location.replace("/") after
       * this resolves. Cleanup below also only runs if Clerk does
       * not unload the page first, so hint/cache always clear. */
      try {
        if (clerk && clerk.signOut) await clerk.signOut();
      } catch (e) {}
      state.user = null;
      state.status = "signed-out";
      try { getStore().set("ws_auth_hint", "0"); } catch (e) {}
      clearAccountCache();
      /* signingOut stays true through this notify so the gate
       * does not navigate; the wrapper navigates once, after. */
      notifyChange();
      signingOut = false;
    })();
    /* Clear on settle, not inside: with no clerk.signOut to await
     * the body completes synchronously, and clearing inside would
     * be overwritten by the assignment above — wedging every
     * later signOut() on a stale resolved promise. */
    signOutPromise.then(function () { signOutPromise = null; });
    return signOutPromise;
  }

  async function getSessionToken() {
    if (!clerk || !clerk.session) return null;
    try { return await clerk.session.getToken(); } catch (e) { return null; }
  }

  /* GET /api/link-licence — what tier (if any) this signed-in
   * account has linked. Cached so gating stays synchronous. */
  async function fetchLinkedTier(fetchFn) {
    var token = await getSessionToken();
    if (!token) return { linked: false, tier: null };
    var f = fetchFn || getFetch();
    var res = await f("/api/link-licence", {
      headers: { Authorization: "Bearer " + token },
    });
    var data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok || !data) {
      // Transient server/network errors must not wipe a paid plan.
      if (res.status === 401 || res.status === 403) clearAccountCache();
      return { linked: false, tier: null };
    }
    if (!data.linked && !data.subscription && !data.pass && !data.seat) {
      clearAccountCache();
      return { linked: false, tier: null };
    }
    try {
      if (data.linked && data.tier) getStore().set(LINKED_TIER_KEY, data.tier);
      else getStore().remove(LINKED_TIER_KEY);
      if (data.email) getStore().set(LINKED_EMAIL_KEY, data.email);
      if (data.subscription) getStore().set(SUBSCRIPTION_KEY, JSON.stringify(data.subscription));
      else getStore().remove(SUBSCRIPTION_KEY);
      if (data.pass) getStore().set(PASS_KEY, JSON.stringify(data.pass));
      else getStore().remove(PASS_KEY);
      if (data.seat) getStore().set(SEAT_KEY, JSON.stringify(data.seat));
      else getStore().remove(SEAT_KEY);
      getStore().remove(SEAT_KEY);
    } catch (e) {}
    var out = { linked: !!data.linked, tier: data.tier || null, email: data.email || null };
    if (data.subscription) out.subscription = data.subscription;
    if (data.pass) out.pass = data.pass;
    if (data.effective_tier) out.effective_tier = data.effective_tier;
    return out;
  }

  /* POST /api/link-licence — attach a licence key to this account.
   * The key is checked locally first (fast, honest error), then
   * verified + stored server-side. The key itself is never stored
   * in the browser beyond the existing localStorage licence slot. */
  async function linkLicence(key, fetchFn) {
    var clean = (key || "").trim();
    if (!clean) return { ok: false, error: "Paste a licence key first." };
    var LIC = (typeof window !== "undefined" && window.WAYBACK_LICENCE) || null;
    if (LIC) {
      var local = await LIC.verifyKey(clean);
      if (!local.valid) return { ok: false, error: "Invalid key: " + local.reason };
    }
    var token = await getSessionToken();
    if (!token) return { ok: false, error: "Sign in first — the link needs your account." };
    var f = fetchFn || getFetch();
    var res = await f("/api/link-licence", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ licence_key: clean }),
    });
    var data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
      return { ok: false, error: (data && data.error) || ("Link failed (HTTP " + res.status + ").") };
    }
    try {
      getStore().set(LINKED_TIER_KEY, data.tier);
      if (data.email) getStore().set(LINKED_EMAIL_KEY, data.email);
    } catch (e) {}
    notifyChange();
    return { ok: true, tier: data.tier, email: data.email || null };
  }

  /* Test hooks + UI-module wiring. */
  function _setStore(s) { store = s; }
  function _setFetch(f) { fetchImpl = f; }
  function _setClerk(c) { clerk = c; syncUserFromClerk(); }
  function _getClerk() { return clerk; }
  function _onChange(fn) { if (typeof fn === "function") changeListeners.push(fn); }
  function _state() { return { status: state.status, user: state.user, signingOut: signingOut }; }
  function _syncUser() { syncUserFromClerk(); }
  function _setStatus(s) { if (!state.user) { state.status = s; notifyChange(); } }

  return {
    PLACEHOLDER: PLACEHOLDER, TIER_RANK: TIER_RANK,
    higherTier: higherTier, resolvePublishableKey: resolvePublishableKey,
    licenceTier: licenceTier, linkedTier: linkedTier, linkedEmail: linkedEmail,
    subscription: subscription, subscriptionTier: subscriptionTier,
    pass: pass, passTier: passTier, seat: seat, seatTier: seatTier,
    isSignedIn: isSignedIn, effectiveTier: effectiveTier, userLabel: userLabel,
    signOut: signOut, getSessionToken: getSessionToken,
    fetchLinkedTier: fetchLinkedTier, linkLicence: linkLicence,
    _setStore: _setStore, _setFetch: _setFetch, _setClerk: _setClerk,
    _getClerk: _getClerk, _onChange: _onChange, _state: _state, _syncUser: _syncUser, _setStatus: _setStatus,
  };
});
