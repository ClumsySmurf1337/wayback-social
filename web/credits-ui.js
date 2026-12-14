// Dashboard text-fetch credits display (issue #32).
//
// Shows the signed-in account's credit balance on the dashboard:
// "Text-fetch credits: N — never expire" + a "Buy 500 more — $15"
// link (the active checkout provider's top-up link from
// web/config.js; pricing.html when the link is a placeholder).
//
// WHERE IT MOUNTS — the layout-redesign agent owns dashboard.html
// right now, so this file mounts itself and never edits the page
// structure: it prefers a <div id="credits-balance"> in the Usage
// card (add that div to dashboard.html — see the header note in
// docs/credits-ledger.md §5), else appends a stat line to #usage,
// else appends to #account-card, else does nothing. The file must
// be loaded on the dashboard AFTER auth.js:
//   <script src="credits-ui.js"></script>
//
// BALANCE SOURCE: GET /api/credits/balance with the Clerk session
// token (the D1 ledger — the authority). If the server cannot be
// reached, it falls back to the Clerk public_metadata mirror
// (clerk.user.publicMetadata.credits_balance, display-only) and
// says so. Signed-out visitors see nothing — credits live on the
// account. Never throws, never clears other dashboard content.
//
// No build step. Browser + Node (module.exports guard at the
// bottom). Node test: web/credits-ui.test.js.
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory();
  } else {
    root.WS_CREDITS = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function $(id) {
    return (typeof document !== "undefined" && document.getElementById)
      ? document.getElementById(id) : null;
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // The active checkout provider's top-up link (same rule as
  // pricing-ui.js: ?checkout= override, else config default).
  // A REPLACE_* placeholder or an empty link is not a link — fall
  // back to the pricing page, where the top-up card lives.
  function topupUrl() {
    var cfg = (typeof window !== "undefined" && window.WAYBACK_SOCIAL_CONFIG) || null;
    if (!cfg || !cfg.CHECKOUT || !cfg.CHECKOUT.links) return "pricing.html";
    var provider = cfg.CHECKOUT.provider || "stripe";
    try {
      var q = new URLSearchParams(
        (typeof location !== "undefined" && location.search) || "");
      var want = q.get("checkout");
      if (want && cfg.CHECKOUT.links[want]) provider = want;
    } catch (e) { /* location unavailable (tests) — keep default */ }
    var link = cfg.CHECKOUT.links[provider] && cfg.CHECKOUT.links[provider].topup;
    if (!link || link.indexOf("REPLACE_") !== -1) return "pricing.html";
    // Zero-paste: signed-in buyer's Clerk id rides as
    // client_reference_id so credits land on the account.
    try {
      var auth = (typeof window !== "undefined" && window.WS_AUTH) || null;
      var user = auth && auth._state && auth._state().user;
      if (user && user.id && /^https?:/.test(link)) {
        var u = new URL(link);
        u.searchParams.set("client_reference_id", user.id);
        return u.toString();
      }
    } catch (e) {}
    return link;
  }

  // Find (or build) the mount element. Returns null when there is
  // nowhere sensible to render — the caller then stays silent.
  function mountEl() {
    var mount = $("credits-balance");
    if (mount) return mount;
    var usage = $("usage");
    if (usage && typeof document !== "undefined" && document.createElement) {
      var stat = document.createElement("div");
      stat.id = "credits-balance";
      usage.appendChild(stat);
      return stat;
    }
    var account = $("account-card");
    if (account && typeof document !== "undefined" && document.createElement) {
      var line = document.createElement("p");
      line.id = "credits-balance";
      account.appendChild(line);
      return line;
    }
    return null;
  }

  function render(el, balance, note) {
    if (!el) return;
    try {
      var A = (typeof window !== "undefined" && window.WS_AUTH) || null;
      if (A && A.pass && A.pass() && A.pass().kind === "admin_grant") {
        el.innerHTML = "<b>Admin access</b> <span class=\"muted\">— text fetches not capped, no credits needed.</span>";
        return;
      }
    } catch (e) {}
    el.innerHTML =
      "<b>" + esc(balance) + "</b> text-fetch credits" +
      " <span class=\"muted\">— never expire. 1 credit = 1 post text fetched past your plan's included cap.</span>" +
      " <a href=\"" + esc(topupUrl()) + "\">Buy 500 more — $15</a>" +
      (note ? " <span class=\"muted\">(" + esc(note) + ")</span>" : "");
  }

  // The metadata mirror, read straight off the Clerk user object
  // (no server round-trip). Returns an integer or null.
  function metadataBalance() {
    try {
      var auth = (typeof window !== "undefined" && window.WS_AUTH) || null;
      var clerk = auth && auth._getClerk ? auth._getClerk() : null;
      var v = clerk && clerk.user && clerk.user.publicMetadata
        ? clerk.user.publicMetadata.credits_balance : null;
      return (typeof v === "number" && Number.isFinite(v)) ? v : null;
    } catch (e) {
      return null;
    }
  }

  // Refresh the display. Server first (the authority), metadata
  // mirror as the fallback when the server cannot be reached.
  // Signed-out: nothing to show, leave the mount empty.
  async function refresh() {
    var el = mountEl();
    if (!el) return;
    var auth = (typeof window !== "undefined" && window.WS_AUTH) || null;
    var token = null;
    try {
      token = auth && auth.getSessionToken ? await auth.getSessionToken() : null;
    } catch (e) { token = null; }
    if (!token) return; // credits live on the account — sign in to see them
    var f = (typeof fetch !== "undefined") ? fetch : null;
    if (f) {
      try {
        var res = await f("/api/credits/balance", {
          headers: { Authorization: "Bearer " + token },
        });
        var data = await res.json().catch(function () { return {}; });
        if (res.ok && typeof data.balance === "number") {
          render(el, data.balance, data.metadata_in_sync === false
            ? "shown from the server — your profile copy was out of date"
            : null);
          return;
        }
      } catch (e) { /* fall through to the metadata mirror */ }
    }
    var meta = metadataBalance();
    if (meta != null) {
      render(el, meta, "from your profile — server balance unavailable");
    }
    // No server and no mirror: leave the mount empty rather than
    // inventing a number.
  }

  // Auto-refresh on dashboard load (after auth.js has initialised).
  function init() {
    if (typeof document === "undefined") return;
    if (document.readyState === "loading" && document.addEventListener) {
      document.addEventListener("DOMContentLoaded", refresh);
    } else {
      refresh();
    }
  }
  init();

  return {
    refresh: refresh,
    _render: render,
    _mountEl: mountEl,
    _topupUrl: topupUrl,
    _metadataBalance: metadataBalance,
  };
});
