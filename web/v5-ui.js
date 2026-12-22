/* ArchiveCheck v5 UI fixes (2026-12-15), small + dependency-free.
   - Swipe hints before wide tables on compact (pricing compare,
     dashboard recent searches, results): hint is CSS-shown <640px.
   - Compact signed-in account bar with avatar entry point; CSS
     shows it only <992px and only in confirmed signed-in state,
     so signed-out/loading shells never see it (no login flash).
   Coverage naming (all 14 networks, didn't-answer != 0) already
   renders per-network in modes.js; admin-uncapped copy is fixed
   at its source in dashboard.html, not patched here. */
(function () {
  "use strict";
  function swipeHints() {
    document.querySelectorAll(".table-responsive").forEach(function (wrap) {
      var tbl = wrap.querySelector("table");
      if (wrap.hidden || (tbl && tbl.hidden)) return; // hint when shown
      if (wrap.previousElementSibling &&
          wrap.previousElementSibling.classList.contains("v5-swipe")) return;
      var hint = document.createElement("p");
      hint.className = "muted v5-swipe";
      hint.textContent = "Swipe table sideways to see all columns →";
      wrap.parentNode.insertBefore(hint, wrap);
    });
  }
  function compactAccount() {
    var main = document.querySelector("main");
    if (!main || document.querySelector(".v5-compact-account")) return;
    var bar = document.createElement("div");
    bar.className = "v5-compact-account";
    bar.innerHTML = '<span class="v5-avatar" aria-hidden="true">A</span>' +
      "<span><b>Your account</b></span>" +
      '<a href="/dashboard.html#account-card">Account &amp; sign out</a>';
    main.insertBefore(bar, main.firstChild);
  }
  function keyboardNav() {
    var toggle = document.querySelector('.app-shell-nav .navbar-toggler');
    var menu = document.getElementById('siteNav');
    if (!toggle || !menu) return;
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape' || toggle.getAttribute('aria-expanded') !== 'true') return;
      if (event.target !== toggle && !menu.contains(event.target)) return;
      event.preventDefault();
      toggle.click();
      toggle.focus();
    });
  }
  function initGuideContents() {
    var contents = document.querySelector('.guide-article .guide-contents');
    if (contents && window.matchMedia && window.matchMedia('(min-width: 992px)').matches) contents.open = true;
  }
  function init() { swipeHints(); compactAccount(); keyboardNav(); initGuideContents(); }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else { init(); }
  // Results tables render after a search; hint those too.
  new MutationObserver(function (records) {
    var hit = records.some(function (r) {
      if (r.type === "attributes") return true;
      return Array.prototype.some.call(r.addedNodes, function (n) {
        return n.nodeType === 1 && (n.classList.contains("table-responsive") ||
          (n.querySelector && n.querySelector(".table-responsive")));
      });
    });
    if (hit) swipeHints();
  }).observe(document.documentElement,
    { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
})();
