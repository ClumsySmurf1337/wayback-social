/* wayback-social — Clerk sign-in UI (Phase 2, issue #6).
 *
 * The browser half of auth.js: loads the Clerk SDK, renders the
 * header auth area, opens Clerk's prebuilt sign-in / sign-up, and
 * signs out. It augments window.WS_AUTH (auth.js must load first).
 * Browser-only — no Node tests; the e2e suite covers it.
 *
 * SDK: @clerk/clerk-js 6.48.0 (MIT) from jsDelivr, loaded only when
 * a real publishable key is configured in web/config.js. Clerk's
 * prebuilt components are used as-is (openSignIn/openSignUp modal,
 * falling back to mounting into #auth-modal). Sign-up bot protection
 * is Clerk's own (Turnstile-based, invisible) — enable it in the
 * Clerk Dashboard under Attack protection; see docs/clerk-auth.md.
 */
(function () {
  "use strict";
  var A = (typeof window !== "undefined" && window.WS_AUTH) || null;
  if (!A) return; // auth.js failed to load — page still works signed out

  var CLERK_CDN =
    "https://cdn.jsdelivr.net/npm/@clerk/clerk-js@6.48.0/dist/clerk.browser.js";

  /* uiState overrides the core status while the SDK is loading or
   * when auth is not configured at all. null = use the core state. */
  var uiState = null;

  /* Production Pages alias (deletedproof.pages.dev): Clerk prod
   * is bound to the canonical domain and cannot load here.
   * Middleware 301s page loads to canonical; this client guard
   * covers cached HTML / middleware bypass — no error banner,
   * sign-in buttons redirect to the same page on canonical. */
  function isProdAlias() {
    try { return window.location.hostname === "deletedproof.pages.dev"; }
    catch (e) { return false; }
  }
  function canonicalUrl() {
    try {
      return "https://archivecheck.northforgelabs.dev" +
        (window.location.pathname || "/") + (window.location.search || "");
    } catch (e) { return "https://archivecheck.northforgelabs.dev/dashboard.html"; }
  }
  function goCanonical() {
    try { window.location.href = canonicalUrl(); } catch (e) {}
    return true;
  }

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  /* Auth gate (John 2026-12-12): account pages must not show
   * usage/tier/billing/history/tools signed out. Elements marked
   * data-auth-required stay hidden until Clerk reports a user;
   * data-auth-guest (the sign-in prompt) shows only signed out.
   * Pages ship them hidden, so there is no flash of account data
   * before Clerk loads. Guest prompt buttons opt in with
   * data-auth-signin / data-auth-signup. */
  /* Effective UI auth state: Clerk's confirmed state, or the
   * uiState override while loading/unconfigured. "loading" is the
   * default until Clerk reports — guest/sign-in UI must NEVER show
   * in that window (John 2026-12-14: dashboard flashed the login
   * screen for a second on every swap). Skeleton placeholders
   * ([data-auth-loading], Bootstrap placeholder-glow) show instead,
   * and site.css enforces the same rules pre-JS via the
   * data-auth-hint stamp from auth-hint.js. */
  function authUiState() {
    if (uiState) return uiState;
    var st = A._state();
    if (st.user) return "signed-in";
    return st.status === "signed-out" ? "signed-out" : "loading";
  }
  var prevAuthState = null;
  function applyAuthGate() {
    if (typeof document === "undefined" || !document.querySelectorAll) return;
    var state = authUiState();
    try {
      /* Never navigate mid-sign-out: Clerk's session teardown is
       * still in flight and unloading can abort it, leaving a
       * valid session that home rehydrates and bounces back to
       * /dashboard (issue #145). The signOut wrapper navigates
       * once, after Clerk finishes. */
      if (A._state().signingOut) return;
      /* A confirmed signed-in visitor landing on the bare home URL starts
       * in the workspace. Explicit homepage/search links, fragments, and
       * query-driven flows remain on the homepage. Never redirect on a
       * transient loading state or while Clerk is signing out. */
      var loc = window.location;
      var home = loc && (loc.pathname === "/" || loc.pathname === "/index.html");
      var params = new URLSearchParams(loc && loc.search || "");
      var onlyBrand = Array.from(params.keys()).every(function (key) { return key === "brand"; });
      var dashboard = loc && /\/dashboard(?:\.html)?\/?$/.test(loc.pathname || "");
      /* Signed-out visitors do not get a dashboard-shaped account page.
       * Return them to the public entry and open the real provider modal
       * after Clerk has confirmed the guest state. Keep only the selected
       * staging brand in the URL; never carry search inputs through it. */
      if ((state === "signed-out" || state === "unconfigured") && dashboard) {
        var publicQuery = params.has("brand")
          ? "?brand=" + encodeURIComponent(params.get("brand")) + "&auth=signin"
          : "?auth=signin";
        loc.replace("/" + publicQuery);
        return;
      }
      if (state === "signed-out" && home && (params.get("auth") === "signin" || params.get("auth") === "signup")) {
        var requestedAuth = params.get("auth");
        var cleanQuery = params.has("brand") ? "?brand=" + encodeURIComponent(params.get("brand")) : "";
        try { document.documentElement.setAttribute("data-auth-state", state); } catch (e) {}
        if (window.history && typeof window.history.replaceState === "function") {
          window.history.replaceState(null, "", (loc.pathname || "/") + cleanQuery + (loc.hash || ""));
        }
        if (requestedAuth === "signup") openSignUp();
        else openSignIn();
        return;
      }
      if (state === "signed-in" && home && !loc.hash && onlyBrand) {
        var brandQuery = params.has("brand") ? "?brand=" + encodeURIComponent(params.get("brand")) : "";
        loc.replace("/dashboard.html" + brandQuery);
        return;
      }
      if (state === "signed-in" || state === "signed-out") prevAuthState = state;
    } catch (e) {}
    try {
      document.documentElement.setAttribute("data-auth-state", state);
    } catch (e) {}
    var signedIn = state === "signed-in";
    var guest = state === "signed-out" || state === "unconfigured";
    document.querySelectorAll("[data-auth-required]").forEach(function (el) {
      el.hidden = !signedIn;
    });
    document.querySelectorAll("[data-auth-guest]").forEach(function (el) {
      el.hidden = !guest;
    });
    document.querySelectorAll("[data-auth-loading]").forEach(function (el) {
      el.hidden = state !== "loading";
    });
    document.querySelectorAll("[data-auth-signin]").forEach(function (el) {
      el.onclick = function () { openSignIn(); };
    });
    document.querySelectorAll("[data-auth-signup]").forEach(function (el) {
      el.onclick = function () { openSignUp(); };
    });
  }

  function renderNavSignin() {
    var nav = document.querySelector && document.querySelector(".nav-signin");
    if (!nav) return;
    var user = A._state().user;
    if (user) { nav.textContent = "My account"; nav.setAttribute("href", "/dashboard.html"); nav.onclick = null; }
    else if (A._state().status === "signed-out" || uiState === "unconfigured") {
      nav.textContent = "Sign in";
      nav.setAttribute("href", isProdAlias() ? canonicalUrl() : "/dashboard.html");
      nav.onclick = function (ev) {
        if (isProdAlias()) return; // follow canonical href
        if (ev && ev.preventDefault) ev.preventDefault();
        openSignIn();
      };
    }
    // While loading, keep the hint-based label from branding.js;
    // site.css keeps it invisible when the hint is unknown.
  }
  function renderNavSignup() {
    var signup = document.querySelector && document.querySelector(".v5-get-started");
    if (!signup) return;
    if (A._state().user) {
      signup.textContent = "My account";
      signup.setAttribute("href", "/dashboard.html");
      signup.onclick = null;
      return;
    }
    if (A._state().status === "signed-out" || uiState === "unconfigured") {
      signup.textContent = "Get started";
      signup.setAttribute("href", "/?auth=signup");
      signup.onclick = function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        openSignUp();
      };
    }
  }
  function renderAuth() {
    applyAuthGate();
    if (typeof document !== "undefined") { renderNavSignin(); renderNavSignup(); }
    if (typeof document === "undefined") return;
    var area = document.getElementById("auth-area");
    if (!area) return;
    var st = uiState || A._state().status;
    if (st === "unconfigured") {
      if (isProdAlias()) {
        area.innerHTML =
          '<a class="btn btn-sm btn-outline-secondary" href="' + canonicalUrl() + '">Sign in</a> ' +
          '<a class="btn btn-sm btn-outline-secondary" href="' + canonicalUrl() + '">Sign up</a>';
      } else {
        area.innerHTML = '<span class="muted">Sign-in coming soon — free search works without an account.</span>';
      }
      return;
    }
    if (st === "loading") {
      area.innerHTML = '<span class="placeholder-glow" aria-hidden="true"><span class="placeholder auth-skeleton-pill"></span></span><span class="visually-hidden">Checking your sign-in…</span>';
      return;
    }
    var user = A._state().user;
    if (user) {
      area.innerHTML =
        '<span class="badge rounded-pill pill good">Signed in as ' + esc(A.userLabel()) + '</span> ' +
        '<a class="btn btn-sm btn-outline-primary" href="dashboard.html">My account</a> ' +
        '<button class="btn btn-sm btn-outline-secondary" id="auth-signout" type="button">Sign out</button>';
      var so = document.getElementById("auth-signout");
      if (so) so.addEventListener("click", function () { signOut(); });
      return;
    }
    area.innerHTML =
      '<button class="btn btn-sm btn-outline-secondary" id="auth-signin" type="button">Sign in</button> ' +
      '<button class="btn btn-sm btn-outline-secondary" id="auth-signup" type="button">Sign up</button>';
    var si = document.getElementById("auth-signin");
    if (si) si.addEventListener("click", function () { openSignIn(); });
    var su = document.getElementById("auth-signup");
    if (su) su.addEventListener("click", function () { openSignUp(); });
  }

  /* Clerk v6 script-tag integration (clerk.com/docs JavaScript quickstart,
   * <script> tab): the bundle reads its publishable key from the
   * data-clerk-publishable-key attribute and sets window.Clerk to the
   * (already constructed) instance — it is NOT a constructor. The
   * `new Clerk(key)` form is only for the NPM/bundler path
   * (import Clerk from "@clerk/clerk-js"). Mixing the two broke sign-in
   * on the preview ("ClerkCtor is not a constructor", 2026-11-27): the
   * script loaded fine, but `new window.Clerk(key)` is invalid. */
  function loadSdk(key) {
    return new Promise(function (resolve, reject) {
      if (typeof document === "undefined") return reject(new Error("no document"));
      if (typeof window !== "undefined" && window.Clerk) return resolve(window.Clerk);
      var s = document.createElement("script");
      s.src = CLERK_CDN;
      s.async = true;
      s.crossOrigin = "anonymous";
      s.setAttribute("data-clerk-publishable-key", key);
      s.onload = function () { resolve(window.Clerk); };
      s.onerror = function () { reject(new Error("Clerk SDK failed to load from " + CLERK_CDN)); };
      document.head.appendChild(s);
    });
  }

  /* The UI bundle holds Clerk's prebuilt components (the SignIn
   * modal, etc.). Script mode needs TWO scripts: clerk.browser.js
   * sets window.Clerk (the instance) and ui.browser.js defines
   * window.__internal_ClerkUICtor (the UI constructor), which must
   * be passed to clerk.load({ ui: { ClerkUI } }). Loading only the
   * SDK leaves load() degraded — the Sign in button renders, but
   * openSignIn() throws "Clerk was not loaded with Ui components"
   * (2026-11-27). The UI bundle comes from the Frontend API host,
   * which is the base64 part of the publishable key. */
  function frontendApiHost(key) {
    try {
      var b64 = String(key).split("_").slice(2).join("_")
        .replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4) b64 += "=";
      return atob(b64).replace(/\$$/, "");
    } catch (e) { return null; }
  }
  function loadUiBundle(key) {
    return new Promise(function (resolve, reject) {
      if (typeof document === "undefined") return reject(new Error("no document"));
      if (typeof window !== "undefined" && window.__internal_ClerkUICtor) {
        return resolve(window.__internal_ClerkUICtor);
      }
      var host = frontendApiHost(key);
      if (!host) return reject(new Error("Clerk publishable key has no Frontend API host"));
      var s = document.createElement("script");
      s.src = "https://" + host + "/npm/@clerk/ui@1/dist/ui.browser.js";
      s.async = true;
      s.crossOrigin = "anonymous";
      s.onload = function () {
        var ctor = (typeof window !== "undefined" && window.__internal_ClerkUICtor) || null;
        if (!ctor) return reject(new Error("Clerk UI bundle loaded but did not define its constructor"));
        resolve(ctor);
      };
      s.onerror = function () { reject(new Error("Clerk UI bundle failed to load from " + s.src)); };
      document.head.appendChild(s);
    });
  }

  /* Dev/prod env swap (docs/clerk-env-swap.md): the deployed
   * environment's public keys come from /api/config
   * (web/runtime-config.js). It wins when it returns a real key;
   * otherwise the static config.js value (the dev key) applies.
   * EXCEPT on a production host whose endpoint answered without a
   * key: runtime-config sets clerkStaticFallbackBlocked, and the
   * static dev key must NOT be used — production sign-ins would
   * silently run on the dev Clerk instance (found live 2026-11-27).
   * Never throws — a missing module or a failed fetch just means
   * the static fallback. */
  async function runtimeConfig() {
    try {
      var RC = (typeof window !== "undefined" && window.WS_RUNTIME_CONFIG) || null;
      if (!RC || typeof RC.get !== "function") return null;
      return await RC.get();
    } catch (e) { return null; }
  }

  /* Per-host brand for Clerk's prebuilt UI. The Clerk application
   * name is global (dashboard rename Socialz -> ArchiveCheck is a
   * Clerk Dashboard step, not code), so localization titles carry
   * the subdomain brand: ArchiveCheck / DeletedProof /
   * HandleHistory / PostTrace / PastProof. */
  function brandInfo() {
    try {
      var B = window.ArchiveBranding;
      if (B && B.getBrand) return B.getBrand(window.location.hostname, window.location.search) || {};
    } catch (e) {}
    return {};
  }
  function clerkOptions() {
    var info = brandInfo();
    var brand = info.name || "ArchiveCheck";
    /* Apex indigo fallback when branding.js has not loaded (or the
     * brand carries no accent); ink is the text colour on accent. */
    var accent = info.accent || "#454cd0";
    var ink = (info.theme && info.theme.ink) || "#ffffff";
    return {
      localization: {
        signIn: { start: {
          title: "Sign in to " + brand,
          subtitle: "Welcome back — your plan follows you.",
        } },
        signUp: { start: {
          title: "Create your " + brand + " account",
          subtitle: "Free search needs no account. Sign up to keep your plan on every device.",
        } },
      },
      /* Blank Continue button: site.css styles bare `button` with no
       * text color, which Clerk's primary button inherited on a
       * light background. Pin explicit colors here (and in site.css
       * .cl-formButtonPrimary as a belt-and-braces override). */
      appearance: {
        variables: { colorPrimary: accent, colorTextOnPrimaryBackground: ink },
        elements: {
          formButtonPrimary: { backgroundColor: accent, color: ink },
        },
      },
    };
  }

  async function initAuth(cfg) {
    if (isProdAlias()) {
      uiState = "unconfigured";
      if (A._setStatus) A._setStatus("signed-out");
      renderAuth();
      return;
    }
    var rc = await runtimeConfig();
    var key = (rc && rc.clerk && rc.clerk.publishable_key) ||
      (rc && rc.clerkStaticFallbackBlocked ? null : A.resolvePublishableKey(cfg));
    if (!key) { uiState = "unconfigured"; if (A._setStatus) A._setStatus("unconfigured"); renderAuth(); return; }
    uiState = "loading";
    renderAuth();
    try {
      var clerk = await loadSdk(key);
      if (!clerk || typeof clerk.load !== "function") {
        throw new Error("Clerk SDK loaded but window.Clerk has no load()");
      }
      var uiCtor = await loadUiBundle(key);
      await clerk.load(Object.assign({ ui: { ClerkUI: uiCtor }, telemetry: false }, clerkOptions()));
      /* _setClerk AFTER load(): it syncs clerk.user immediately,
       * and pre-load user is always null — syncing then stamped
       * hint "0", wiped the linked-tier/pass cache and flashed
       * "Sign in" on the dashboard for signed-in users on every
       * page load, before Clerk reported the real session. */
      A._setClerk(clerk);
      if (clerk.addListener) clerk.addListener(function () { A._syncUser(); });
      A._syncUser();
      uiState = null;
      renderAuth();
    } catch (e) {
      uiState = "unconfigured";
      if (A._setStatus) A._setStatus("unconfigured");
      var area = document.getElementById("auth-area");
      if (area && !isProdAlias()) area.textContent = "Sign-in couldn't load — free search still works. Refresh to retry.";
      if (isProdAlias()) renderAuth();
      applyAuthGate();
    }
  }

  /* Sign-in must never fail silently. On 2026-11-27 the preview
   * rendered a Sign in button whose click did nothing — no form,
   * no error anywhere on the page — because openSignIn() threw
   * inside Clerk (UI components not ready) and the throw escaped
   * the click handler, and the mount fallback swallowed its own
   * errors with `return false`. Every failure path below writes
   * its reason into #auth-area (homepage) or #account-status
   * (dashboard), so the user — and any live check — can see it. */
  function authError(msg) {
    if (typeof document === "undefined") return;
    var text = "Sign-in couldn't open (" + msg + ") — free search still works.";
    var area = document.getElementById("auth-area") || document.getElementById("account-status");
    if (area) { area.textContent = text; return; }
    /* Pricing/research ship neither mount — without this banner
     * the failure was silent there (dead Sign in button). */
    try {
      var banner = document.getElementById("auth-error-banner");
      if (!banner && document.createElement && document.body) {
        banner = document.createElement("div");
        banner.id = "auth-error-banner";
        banner.className = "alert alert-warning";
        banner.setAttribute("role", "alert");
        document.body.insertBefore(banner, document.body.firstChild || null);
      }
      if (banner) banner.textContent = text;
    } catch (e) {}
  }
  /* Which Clerk component currently owns #auth-mount, so reopening
   * (close -> Sign in again, or sign-in -> sign-up) unmounts it
   * first. Clearing innerHTML alone left Clerk believing the
   * component was still mounted; the remount then rendered an
   * empty dialog — "can't sign back in after sign-out". */
  var mountedAuth = null;
  function unmountAuth(clerk, mount) {
    if (!mountedAuth || !clerk || !mount) { mountedAuth = null; return; }
    try {
      if (mountedAuth === "signup" && clerk.unmountSignUp) clerk.unmountSignUp(mount);
      else if (clerk.unmountSignIn) clerk.unmountSignIn(mount);
    } catch (e) {}
    mountedAuth = null;
  }
  function openAuthModal(which) {
    if (typeof document === "undefined") return false;
    if (isProdAlias()) return goCanonical();
    var clerk = A._getClerk();
    if (!clerk) { authError("sign-in service not loaded"); return false; }
    /* Mount into our own <dialog> first: Clerk's openSignIn
     * portal rendered a dim overlay with no visible card on the
     * dashboard (z-index under the app shell, 2026-12-14 browser
     * proof). A native top-layer dialog always shows. Create it
     * on pages that don't ship one. */
    var dlg = document.getElementById("auth-modal");
    var mount = document.getElementById("auth-mount");
    if ((!dlg || !mount) && document.createElement && document.body) {
      dlg = document.createElement("dialog");
      dlg.id = "auth-modal";
      dlg.className = "app-dialog shadow";
      mount = document.createElement("div");
      mount.id = "auth-mount";
      var closeBtn = document.createElement("button");
      closeBtn.className = "btn btn-outline-secondary btn2";
      closeBtn.textContent = "Close";
      closeBtn.onclick = function () { if (dlg.close) dlg.close(); };
      dlg.appendChild(mount);
      dlg.appendChild(closeBtn);
      document.body.appendChild(dlg);
    }
    if (!dlg || !mount) {
      var opener = which === "signup" ? clerk.openSignUp : clerk.openSignIn;
      if (typeof opener === "function") {
        try { opener.call(clerk); return true; }
        catch (e) { authError(e && e.message ? e.message : "sign-in failed"); return false; }
      }
      authError("sign-in panel missing on this page"); return false;
    }
    if (dlg.addEventListener && !dlg._authCloseWired) {
      dlg._authCloseWired = true;
      dlg.addEventListener("close", function () {
        unmountAuth(A._getClerk(), document.getElementById("auth-mount"));
      });
    }
    unmountAuth(clerk, mount);
    mount.innerHTML = "";
    /* Show first, mount second: mounting into a display:none
     * <dialog> gave Clerk a zero-size container and an empty
     * overlay card. Guard dlg.open — showModal() on an open
     * dialog throws InvalidStateError out of the click handler. */
    try {
      if (typeof dlg.showModal === "function" && !dlg.open) dlg.showModal();
    } catch (e) { authError(e && e.message ? e.message : "sign-in failed"); return false; }
    /* Land on the dashboard after email AND Google/OAuth sign-in
     * (fallbackRedirectUrl is the current Clerk prop name,
     * afterSignInUrl/afterSignUpUrl the legacy ones — unknown
     * props are ignored). Without it OAuth returned to whatever
     * the Clerk dashboard had configured, stranding sign-back-in. */
    var props = which === "signup"
      ? { fallbackRedirectUrl: "/dashboard.html", afterSignUpUrl: "/dashboard.html" }
      : { fallbackRedirectUrl: "/dashboard.html", afterSignInUrl: "/dashboard.html" };
    try {
      if (which === "signup" && clerk.mountSignUp) clerk.mountSignUp(mount, props);
      else if (clerk.mountSignIn) clerk.mountSignIn(mount, props);
      else {
        if (dlg.close) dlg.close();
        authError("Clerk UI components not loaded"); return false;
      }
      mountedAuth = which;
    } catch (e) {
      if (dlg.close) { try { dlg.close(); } catch (e2) {} }
      authError(e && e.message ? e.message : "sign-in failed"); return false;
    }
    return true;
  }
  function openSignIn() { return openAuthModal("signin"); }
  function openSignUp() { return openAuthModal("signup"); }
  var coreSignOut = A.signOut;
  async function signOut() {
    /* The ONE navigation of the sign-out flow, after Clerk's
     * teardown has fully resolved (core passes no redirectUrl,
     * the gate is suppressed while signingOut — issue #145).
     * replace(), not href: Back must not return to the dashboard
     * shell. */
    await coreSignOut();
    prevAuthState = "signed-out";
    try { window.location.replace("/"); }
    catch (e) {
      try { window.location.href = "/"; } catch (e2) { renderAuth(); }
    }
  }

  /* Re-render on auth change, and re-apply the tier caps. */
  A._onChange(function () {
    renderAuth();
    // A same-page sign-in can finish without a redirect. Release the
    // top-layer dialog so the newly unlocked workspace is reachable.
    if (A.isSignedIn && A.isSignedIn()) {
      var dialog = document.getElementById("auth-modal");
      if (dialog && dialog.open && dialog.close) dialog.close();
    }
    try { if (typeof window !== "undefined" && window.applyTier) window.applyTier(); } catch (e) {}
  });

  A.initAuth = initAuth;
  A.openSignIn = openSignIn;
  A.openSignUp = openSignUp;
  A.signOut = signOut;
  A.renderAuth = renderAuth;
  A.applyAuthGate = applyAuthGate;
  A._clerkOptions = clerkOptions;
  A._isProdAlias = isProdAlias;
  A._canonicalUrl = canonicalUrl;

  if (typeof document !== "undefined") {
    var boot = function () {
      var cfg = (typeof window !== "undefined" && window.WAYBACK_SOCIAL_CONFIG) || {};
      renderAuth(); // stamp loading state + skeleton before any await
      initAuth(cfg);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})();
