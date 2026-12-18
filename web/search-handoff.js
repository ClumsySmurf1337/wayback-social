/* Move an unfinished homepage query to the dashboard in this tab only. */
(function () {
  "use strict";
  var key = "archivecheck.search-handoff.v1";
  var home = document.body && document.body.hasAttribute("data-brand-page");
  var handle = document.getElementById("handle");
  var network = document.getElementById("network");
  if (!handle || !network) return;
  if (home) {
    var link = document.querySelector(".home-search-note a[href*='dashboard']");
    if (link) link.addEventListener("click", function () {
      try {
        var value = handle.value.trim();
        if (value) sessionStorage.setItem(key, JSON.stringify({ handle: value, network: network.value }));
        else sessionStorage.removeItem(key);
      } catch (e) { /* navigation remains usable without storage */ }
    });
    return;
  }
  if (!/^\/dashboard(?:\.html)?$/.test(location.pathname)) return;
  function restore() {
    if (document.documentElement.getAttribute("data-auth-state") !== "signed-in") return false;
    try {
      var raw = sessionStorage.getItem(key);
      if (!raw) return true;
      var data = JSON.parse(raw);
      sessionStorage.removeItem(key);
      if (!data || typeof data.handle !== "string" || data.handle.length > 500) return true;
      handle.value = data.handle;
      if (typeof data.network === "string" && Array.from(network.options).some(function (option) { return option.value === data.network; })) {
        network.value = data.network;
        network.dispatchEvent(new Event("change", { bubbles: true }));
      }
      // The target was hidden while signed out, so the browser may not
      // have scrolled to the hash. Put focus back in the restored form.
      if (typeof handle.focus === "function") handle.focus();
    } catch (e) { try { sessionStorage.removeItem(key); } catch (ignored) {} }
    return true;
  }
  if (!restore() && typeof MutationObserver !== "undefined") {
    var observer = new MutationObserver(function () { if (restore()) observer.disconnect(); });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-auth-state"] });
  }
})();
