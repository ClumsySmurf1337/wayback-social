/* wayback-social — credential headers + proxy gate errors.
 *
 * The archive proxies (/api/cdx, /api/arquivo, /api/ghostarchive,
 * /api/commoncrawl, /api/live-check) now enforce tier caps and
 * rate limits server-side. They resolve the caller's tier from:
 *   - header x-licence-key: <stored DP2 key>, and/or
 *   - header Authorization: Bearer <Clerk session token>.
 * This module builds those headers (header only — a key in a URL
 * would land in logs) and turns the proxies' 403/429 answers into
 * errors the console can show honestly:
 *   403 gate   {error, tier, required_tier, feature, flag?}
 *   403 suspended {ok:false, error:"account suspended — …"}
 *   429        {error, tier, limit_per_hour, retry_after_seconds}
 * A gate/rate-limit/suspended answer is also remembered in
 * lastGate() so the search UI can surface it on the status line
 * instead of reporting "0 captures" or "didn't answer".
 *
 * Credentials go ONLY to our own /api/* proxies — never to
 * web.archive.org / arquivo.pt direct calls. Callers merge these
 * headers only on proxy requests.
 *
 * Browser + Node (module.exports guard); tested by
 * web/api-auth.test.js. Load after auth.js, before console-fetch.js.
 */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory();
  } else {
    root.WS_API_AUTH = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var authImpl = null;   // injectable WS_AUTH (tests)
  var storeImpl = null;  // injectable localStorage-like (tests)
  var gate = null;       // last gate/429/suspended error this search

  function getAuth() {
    if (authImpl) return authImpl;
    try {
      if (typeof window !== "undefined" && window.WS_AUTH) return window.WS_AUTH;
    } catch (e) {}
    return null;
  }
  function getStore() {
    if (storeImpl) return storeImpl;
    try {
      if (typeof localStorage !== "undefined") return localStorage;
    } catch (e) {}
    return null;
  }

  /* The licence key stored on this device (console.js /
   * dashboard.html write ws_licence; config.js LICENCE.storage_key
   * names the slot). "" when none. */
  function storedLicenceKey() {
    var store = getStore();
    if (!store) return "";
    var slot = "ws_licence";
    try {
      var cfg = (typeof window !== "undefined" && window.WAYBACK_SOCIAL_CONFIG) || null;
      if (cfg && cfg.LICENCE && cfg.LICENCE.storage_key) slot = cfg.LICENCE.storage_key;
    } catch (e) {}
    try { return (store.getItem(slot) || "").trim(); } catch (e) { return ""; }
  }

  /* Headers for one /api/* proxy request. Licence key when stored;
   * Clerk Bearer token when signed in. Both may ride together —
   * the server takes the higher tier. Never throws: a token
   * failure just means the licence key (or anonymous) applies. */
  async function credentialHeaders(extra) {
    var headers = {};
    // The public homepage intentionally uses the Free search experience.
    if (typeof location !== "undefined" && (location.pathname === "/" || location.pathname === "/index.html")) {
      headers["x-archivecheck-search-mode"] = "free";
    }
    if (extra) for (var k in extra) headers[k] = extra[k];
    var key = storedLicenceKey();
    if (key) headers["x-licence-key"] = key;
    var auth = getAuth();
    if (auth && auth.isSignedIn && auth.isSignedIn() && auth.getSessionToken) {
      try {
        var token = await auth.getSessionToken();
        if (token) headers.Authorization = "Bearer " + token;
      } catch (e) { /* signed-in token unavailable — key/anon applies */ }
    }
    return headers;
  }

  function isSuspendedBody(body) {
    return !!(body && typeof body.error === "string" &&
      body.error.indexOf("account suspended") === 0);
  }

  /* Build the Error for a non-OK proxy answer. `label` names the
   * source label ("The index", …) for the
   * generic fallback. Gate/429/suspended errors carry flags the
   * UI branches on; the message is user-ready. */
  function proxyError(status, body, label) {
    body = body || {};
    var err;
    if (isSuspendedBody(body)) {
      // Shown exactly as the server wrote it.
      err = new Error(body.error);
      err.suspended = true;
    } else if (status === 403 && body.required_tier) {
      err = new Error(body.error ||
        ("This is a " + body.required_tier + " feature — see Pricing to upgrade."));
      err.gate = true;
      err.requiredTier = body.required_tier;
      err.feature = body.feature || null;
      err.tier = body.tier || null;
      err.flag = body.flag || null;
      if (err.message.indexOf("Pricing") === -1) {
        err.message += " See Pricing in the menu to upgrade.";
      }
    } else if (status === 429 && (body.retry_after_seconds != null || body.limit_per_hour != null)) {
      var mins = body.retry_after_seconds != null
        ? Math.max(1, Math.ceil(body.retry_after_seconds / 60)) : null;
      err = new Error(body.error ||
        ("Rate limit reached" + (mins ? " — try again in " + mins + " min" : "") +
         ", or upgrade for a higher limit."));
      err.rateLimited = true;
      err.tier = body.tier || null;
      err.limitPerHour = body.limit_per_hour != null ? body.limit_per_hour : null;
      err.retryAfterSeconds = body.retry_after_seconds != null ? body.retry_after_seconds : null;
    } else {
      err = new Error(body.error ||
        ((label || "The archive") + " answered HTTP " + status));
    }
    err.status = status;
    if (err.gate || err.rateLimited || err.suspended) gate = err;
    return err;
  }

  /* Throw the proxyError for a non-OK response; no-op when OK.
   * Parses the JSON error body when there is one. */
  async function throwIfProxyError(res, label) {
    if (!res || res.ok) return;
    var body = null;
    try { body = await res.json(); } catch (e) {}
    throw proxyError(res.status, body, label);
  }

  /* The last gate/429/suspended error, for the status line.
   * clearGate() at search start so a stale prompt never leaks
   * into the next search. */
  function lastGate() { return gate; }
  function clearGate() { gate = null; }
  function gateMessage() { return gate ? gate.message : ""; }

  var serverTier = null;
  function broadHeaders(broad) {
    return broad && broad.session
      ? { "x-broad-session": broad.session, "x-broad-network": broad.network } : null;
  }
  function noteLocked(res, rows) {
    try {
      var n = res && res.headers && res.headers.get("x-locked-count");
      if (n) rows.lockedCount = Number(n) || 0;
      var t = res && res.headers && res.headers.get("x-archivecheck-tier");
      if (t) serverTier = t;
    } catch (e) {}
    return rows;
  }
  /* Server-authoritative tier/session. POST creates broad session;
   * GET is tier-only. Returns parsed body or null (localhost dev). */
  async function fetchServerTier(createSession) {
    try {
      // Bounded: search() awaits this before searching, so a
      // stalled session endpoint must not hang the search. On
      // timeout the caller falls back (single: local caps, the
      // proxies still enforce server-side; broad: honest error).
      var ctrl = (typeof AbortController !== "undefined")
        ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 10_000) : null;
      var res;
      try {
        res = await fetch("/api/search-session", {
          method: createSession ? "POST" : "GET",
          headers: await credentialHeaders(),
          signal: ctrl ? ctrl.signal : undefined,
        });
      } finally { if (timer) clearTimeout(timer); }
      if (!res.ok) return null;
      var body = await res.json();
      if (body && body.tier) serverTier = body.tier;
      return body;
    } catch (e) { return null; }
  }
  function _setAuth(a) { authImpl = a; }
  function _setStore(s) { storeImpl = s; }

  return {
    storedLicenceKey: storedLicenceKey,
    credentialHeaders: credentialHeaders,
    broadHeaders: broadHeaders, noteLocked: noteLocked,
    fetchServerTier: fetchServerTier,
    serverTier: function () { return serverTier; },
    proxyError: proxyError,
    throwIfProxyError: throwIfProxyError,
    lastGate: lastGate, clearGate: clearGate, gateMessage: gateMessage,
    _setAuth: _setAuth, _setStore: _setStore,
  };
});
