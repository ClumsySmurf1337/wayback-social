/* ArchiveCheck — pre-paint auth hint (no login flash, 2026-12-14).
 * Loaded synchronously in <head> before first paint. Reads only the
 * last-known hint auth.js wrote (ws_auth_hint: "1" signed in,
 * "0" signed out) and stamps it on <html> so site.css can keep
 * every sign-in/guest element hidden until Clerk confirms the real
 * state (auth-ui.js sets data-auth-state). The hint is cosmetic:
 * it never grants anything — server + Clerk stay the authority. */
(function () {
  "use strict";
  var hint = "unknown";
  try {
    var v = localStorage.getItem("ws_auth_hint");
    if (v === "1") hint = "in";
    else if (v === "0") hint = "out";
  } catch (e) { /* private mode etc. — stay unknown, skeleton shows */ }
  try {
    document.documentElement.setAttribute("data-auth-hint", hint);
  } catch (e) {}
})();
