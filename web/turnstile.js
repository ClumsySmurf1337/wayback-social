/* wayback-social — Cloudflare Turnstile bot check (issue #6 follow-up).
 *
 * Turnstile is a BOT CHECK, not a login (docs/cloudflare-auth-options.md):
 * free, unlimited verifications. It proves the visitor is human; it
 * does not know who they are. Two places use it:
 *
 *  1. Sign-up: Clerk's OWN bot sign-up protection, which is
 *     Turnstile-based and invisible for 99.9% of users — enabled in
 *     the Clerk Dashboard (Attack protection), no widget code here.
 *  2. Search form (this file): an invisible Turnstile widget. Before
 *     a search runs, the page executes the challenge and gets a token;
 *     every CDX request of that search carries the token (+ one
 *     idempotency key per search) to /api/cdx, and the Function
 *     verifies it against Cloudflare's siteverify endpoint. That is
 *     what stops bots burning the proxy's 100k req/day budget.
 *
 * Turnstile tokens are SINGLE-USE: validating the same token twice
 * returns "timeout-or-duplicate". A broad search makes many CDX
 * requests, so the page sends one idempotency key per search and the
 * Function passes it to siteverify — repeated validations of the same
 * token with the same key return the cached outcome.
 *
 * When no site key is configured (the default until the human step
 * in docs/clerk-auth.md is done), this module is a no-op: no script
 * is loaded, no widget renders, searches run exactly as before.
 * The secret key NEVER appears here — it lives in a Pages env var
 * (TURNSTILE_SECRET_KEY) and only the Function sees it.
 *
 * Official test keys (Cloudflare docs — public dummy keys, safe to
 * use in tests): site key 1x00000000000000000000AA always passes,
 * 2x00000000000000000000AB always blocks, 3x00000000000000000000FF
 * forces an interactive challenge. The matching test secrets are in
 * docs/clerk-auth.md (server side only).
 *
 * Works in the browser (window.WS_TURNSTILE) and in Node
 * (module.exports) — pure parts tested by web/turnstile.test.js.
 */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory();
  } else {
    root.WS_TURNSTILE = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var TURNSTILE_API = "https://challenges.cloudflare.com/turnstile/v0/api.js";
  var PLACEHOLDER = "REPLACE_TURNSTILE_SITE_KEY";
  var TEST_SITEKEY_PASS = "1x00000000000000000000AA";
  var TEST_SITEKEY_BLOCK = "2x00000000000000000000AB";
  var TEST_SITEKEY_CHALLENGE = "3x00000000000000000000FF";
  /* Cloudflare tokens live 300s; broad search runs minutes, so a
   * 60s TTL dropped the token mid-search and later proxy calls
   * 403'd as "bot check required" (timeout-or-duplicate family).
   * 240s keeps one token+idem for the whole search with margin. */
  var TOKEN_TTL_MS = 240 * 1000;
  var CHALLENGE_TIMEOUT_MS = 15 * 1000;
  var SCRIPT_TIMEOUT_MS = 10 * 1000;

  var STATUS_CHECKING = "Checking you're human\u2026 if a bot-check " +
    "challenge appears above, complete it to continue.";
  var STATUS_FAILED = "Verification failed \u2014 the bot check didn't " +
    "complete, so no search was run. Tap Search to retry, or sign " +
    "in to skip the bot check.";

  /* Visible status in the search card (index/research wrap the
   * widget + #turnstile-status directly under Search / inside
   * <main>). Invisible mode renders nothing until an interactive
   * challenge is needed, and the page-load warm-up used to swallow
   * failures silently \u2014 so a failed check looked like nothing
   * happened (or its text sat off-screen). States: checking and
   * failed reserve widget space via CSS [data-state]; idle (never
   * ran / succeeded / signed-in / unconfigured) collapses and
   * hides the line. No DOM (Node tests) or no widget = no-op. */
  function setWidgetStatus(state) {
    try {
      if (typeof document === "undefined" || !document.getElementById) return;
      var widget = document.getElementById("turnstile-widget");
      if (!widget) return;
      var wrap = document.getElementById("turnstile-wrap");
      var status = document.getElementById("turnstile-status");
      if (!status && document.createElement && widget.parentNode &&
          widget.parentNode.insertBefore) {
        status = document.createElement("p");
        status.id = "turnstile-status";
        status.className = "turnstile-status";
        if (status.setAttribute) {
          status.setAttribute("role", "status");
          status.setAttribute("aria-live", "polite");
        }
        widget.parentNode.insertBefore(status, widget.nextSibling || null);
      }
      [widget, wrap].forEach(function (el) {
        if (el && el.dataset) el.dataset.state = state;
        else if (el && el.setAttribute) el.setAttribute("data-state", state);
      });
      if (!status) return;
      if (state === "checking") {
        status.textContent = STATUS_CHECKING; status.hidden = false;
      } else if (state === "failed") {
        status.textContent = STATUS_FAILED; status.hidden = false;
      } else {
        status.textContent = ""; status.hidden = true;
      }
    } catch (e) {}
  }

  var turnstileObj = null; // injectable for tests
  var widgetId = null;
  var cached = null; // {token, idem, at}
  var scriptPromise = null;

  function resolveSiteKey(cfg) {
    if (!cfg || !cfg.TURNSTILE) return null;
    if (cfg.TURNSTILE.enabled === false) return null;
    var k = cfg.TURNSTILE.site_key || "";
    if (!k || k.indexOf("REPLACE") >= 0) return null;
    return k;
  }
  function isConfigured(cfg) { return !!resolveSiteKey(cfg); }

  function newIdempotencyKey() {
    try {
      if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    } catch (e) {}
    var s = "";
    var hex = "0123456789abcdef";
    for (var i = 0; i < 32; i++) s += hex[Math.floor(Math.random() * 16)];
    return s.slice(0, 8) + "-" + s.slice(8, 12) + "-" + s.slice(12, 16) + "-" + s.slice(16, 20) + "-" + s.slice(20, 32);
  }

  function isTokenFresh(entry, now) {
    if (!entry || !entry.token || !entry.idem) return false;
    return (now || Date.now()) - entry.at < TOKEN_TTL_MS;
  }

  function currentToken() {
    if (!isTokenFresh(cached)) return null;
    return { token: cached.token, idem: cached.idem };
  }

  function getTurnstile() {
    if (turnstileObj) return turnstileObj;
    if (typeof window !== "undefined" && window.turnstile) return window.turnstile;
    return null;
  }

  function loadScript() {
    if (scriptPromise) return scriptPromise;
    scriptPromise = new Promise(function (resolve, reject) {
      if (typeof document === "undefined") return reject(new Error("no document"));
      if (getTurnstile()) return resolve(getTurnstile());
      var s = document.createElement("script");
      s.src = TURNSTILE_API;
      s.async = true;
      s.defer = true;
      var timer = setTimeout(function () {
        scriptPromise = null; // a hung script must not poison retries
        reject(new Error("Turnstile script timed out"));
      }, SCRIPT_TIMEOUT_MS);
      s.onload = function () { clearTimeout(timer); resolve(getTurnstile()); };
      s.onerror = function () {
        clearTimeout(timer); scriptPromise = null;
        reject(new Error("Turnstile script failed to load"));
      };
      document.head.appendChild(s);
    });
    return scriptPromise;
  }

  function renderWidget(siteKey) {
    var t = getTurnstile();
    if (!t || typeof document === "undefined") return null;
    var el = document.getElementById("turnstile-widget");
    if (!el) return null;
    if (widgetId !== null) return widgetId;
    try {
      widgetId = t.render(el, {
        sitekey: siteKey,
        size: "invisible",
        callback: function (token) {
          cached = { token: token, idem: newIdempotencyKey(), at: Date.now() };
          setWidgetStatus("idle");
          if (pendingResolve) { var r = pendingResolve; pendingResolve = null; r(currentToken()); }
        },
        "error-callback": function () {
          if (pendingReject) { var rj = pendingReject; pendingReject = null; rj(new Error("Turnstile challenge error")); }
        },
        "expired-callback": function () { cached = null; },
      });
    } catch (e) { return null; }
    return widgetId;
  }

  var pendingResolve = null;
  var pendingReject = null;

  /* Dev/prod env swap (docs/clerk-env-swap.md): the deployed
   * environment's Turnstile site key comes from /api/config
   * (web/runtime-config.js). It wins when it returns a real key;
   * otherwise the static config.js value applies. Never throws. */
  async function runtimeSiteKey() {
    try {
      var RC = (typeof window !== "undefined" && window.WS_RUNTIME_CONFIG) || null;
      if (!RC || typeof RC.get !== "function") return null;
      var rc = await RC.get();
      return (rc && rc.turnstile && rc.turnstile.site_key) || null;
    } catch (e) { return null; }
  }

  /* Execute the invisible challenge and return {token, idem}, or null
   * when Turnstile is not configured. Reuses a token obtained in the
   * last 240s so one search = one challenge. Throws if the challenge
   * fails or times out — the caller shows an honest error and does
   * not run the search without a token when Turnstile is on. */
  async function ensureTokenOnce(cfg) {
    var siteKey = (await runtimeSiteKey()) ||
      resolveSiteKey(cfg || (typeof window !== "undefined" && window.WAYBACK_SOCIAL_CONFIG) || {});
    if (!siteKey) return null;
    var fresh = currentToken();
    if (fresh) { setWidgetStatus("idle"); return fresh; }
    setWidgetStatus("checking");
    var t = getTurnstile();
    if (!t) {
      try { t = await loadScript(); } catch (e) { throw new Error("Bot check failed to load — check your connection and retry."); }
    }
    if (!t) throw new Error("Bot check unavailable.");
    var wid = renderWidget(siteKey);
    if (wid === null || wid === undefined) throw new Error("Bot check could not start.");
    /* Re-executing a widget that already produced a (now stale)
     * token without reset yields no callback — a full 15s timeout
     * before the retry's reset fixed it. Reset first when stale. */
    if (cached && !isTokenFresh(cached)) {
      cached = null;
      try { if (t.reset) t.reset(wid); } catch (e) {}
    }
    return new Promise(function (resolve, reject) {
      pendingResolve = resolve;
      pendingReject = reject;
      var timer = setTimeout(function () {
        pendingResolve = null; pendingReject = null;
        reject(new Error("Bot check timed out — try again."));
      }, CHALLENGE_TIMEOUT_MS);
      var origResolve = pendingResolve;
      pendingResolve = function (v) { clearTimeout(timer); origResolve(v); };
      var origReject = pendingReject;
      pendingReject = function (e) { clearTimeout(timer); origReject(e); };
      try { t.execute(wid); } catch (e) {
        clearTimeout(timer); pendingResolve = null; pendingReject = null;
        reject(new Error("Bot check failed to start."));
      }
    });
  }

  /* Auto-retry: a single invisible-challenge timeout must never
   * dead-end a search. Reset the widget between attempts so a
   * stuck challenge gets a fresh one. Signed-in users skip
   * entirely (server verifies their Clerk JWT instead). */
  var inFlight = null; // warm-up + search click share one challenge
  async function ensureToken(cfg) {
    try {
      if (typeof window !== "undefined" && window.WS_AUTH &&
          window.WS_AUTH.isSignedIn && window.WS_AUTH.isSignedIn()) {
        setWidgetStatus("idle"); return null;
      }
    } catch (e) {}
    if (inFlight) return inFlight;
    inFlight = ensureTokenRetries(cfg);
    try { return await inFlight; } finally { inFlight = null; }
  }
  async function ensureTokenRetries(cfg) {
    var lastErr = null;
    for (var attempt = 0; attempt < 3; attempt++) {
      try { return await ensureTokenOnce(cfg); }
      catch (e) {
        lastErr = e; cached = null;
        try {
          var t = getTurnstile();
          if (t && widgetId !== null && t.reset) t.reset(widgetId);
        } catch (e2) {}
        if (attempt < 2) await new Promise(function (r) { setTimeout(r, 600); });
      }
    }
    scriptPromise = null; widgetId = null;
    setWidgetStatus("failed");
    throw lastErr || new Error("Bot check timed out — tap Search to retry.");
  }

  /* Warm up on page load so the first search click doesn't wait
   * on script load + challenge. */
  try {
    if (typeof document !== "undefined" && document.addEventListener) {
      document.addEventListener("DOMContentLoaded", function () {
        if (document.getElementById("turnstile-widget")) {
          ensureToken().catch(function () {});
        }
      });
    }
  } catch (e) {}

  /* Test hooks. */
  function _setTurnstile(t) { turnstileObj = t; }
  function _setCached(entry) { cached = entry; }
  function _reset() { widgetId = null; cached = null; scriptPromise = null; pendingResolve = null; pendingReject = null; }

  return {
    TURNSTILE_API: TURNSTILE_API, PLACEHOLDER: PLACEHOLDER,
    TEST_SITEKEY_PASS: TEST_SITEKEY_PASS, TEST_SITEKEY_BLOCK: TEST_SITEKEY_BLOCK,
    TEST_SITEKEY_CHALLENGE: TEST_SITEKEY_CHALLENGE, TOKEN_TTL_MS: TOKEN_TTL_MS,
    STATUS_CHECKING: STATUS_CHECKING, STATUS_FAILED: STATUS_FAILED,
    setWidgetStatus: setWidgetStatus,
    resolveSiteKey: resolveSiteKey, isConfigured: isConfigured,
    newIdempotencyKey: newIdempotencyKey, isTokenFresh: isTokenFresh,
    currentToken: currentToken, ensureToken: ensureToken,
    _setTurnstile: _setTurnstile, _setCached: _setCached, _reset: _reset,
  };
});
