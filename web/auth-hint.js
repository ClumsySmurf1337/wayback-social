/* ArchiveCheck — pre-paint auth hint (no login flash, 2026-12-14).
 * Loaded synchronously in <head> before first paint. Reads only the
 * last-known hint auth.js wrote (ws_auth_hint: "1" signed in,
 * "0" signed out) and stamps it on <html> so site.css can keep
 * every sign-in/guest element hidden until Clerk confirms the real
 * state (auth-ui.js sets data-auth-state). The hint is cosmetic:
 * it never grants anything — server + Clerk stay the authority.
 *
 * The stamped value MUST stay "1" / "0" / "unknown": site.css keys
 * the signed-out shell (no .auth-in nav links, no mobile bottom
 * tab bar) and the signed-in shell (no .auth-out links) off
 * html[data-auth-hint="0"|"1"]. Stamping "in"/"out" here (the
 * first version) matched no CSS rule, so a known signed-out user
 * saw Dashboard/Research tabs on every page until Clerk loaded —
 * and forever on pages without Clerk (sample/trust/guides). */
(function () {
  "use strict";
  var hint = "unknown";
  try {
    var v = localStorage.getItem("ws_auth_hint");
    if (v === "1" || v === "0") hint = v;
  } catch (e) { /* private mode etc. — stay unknown, skeleton shows */ }
  try {
    document.documentElement.setAttribute("data-auth-hint", hint);
  } catch (e) {}
})();
