/* Keep account and billing reachable from the header without dominating the workspace. */
(function () {
  'use strict';
  var panel = document.getElementById('account-panel');
  if (!panel) return;
  var initializedForSignIn = false;
  var targets = { '#account-card': true, '#billing-card': true };
  function openTarget() {
    var hash = window.location.hash;
    if (!targets[hash]) return;
    panel.open = true;
    var target = document.getElementById(hash.slice(1));
    if (target) requestAnimationFrame(function () {
      try { target.focus({ preventScroll: true }); } catch (_) { target.focus(); }
      target.scrollIntoView({ block: 'start' });
    });
  }
  function syncState() {
    var state = document.documentElement.getAttribute('data-auth-state');
    if (state === 'signed-in' && !initializedForSignIn) {
      initializedForSignIn = true;
      if (targets[window.location.hash]) openTarget();
      else if (!panel.contains(document.activeElement)) panel.open = false;
    } else if (state === 'signed-out' || state === 'unconfigured') {
      initializedForSignIn = false;
      panel.open = true;
    }
  }
  document.addEventListener('click', function (event) {
    var link = event.target.closest && event.target.closest('a[href]');
    if (!link) return;
    var url;
    try { url = new URL(link.href, window.location.href); } catch (_) { return; }
    if (url.origin !== window.location.origin || !targets[url.hash]) return;
    if (!/\/(?:dashboard(?:\.html)?|)$/.test(url.pathname)) return;
    panel.open = true;
    if (url.hash === window.location.hash) openTarget();
  });
  window.addEventListener('hashchange', openTarget);
  new MutationObserver(syncState).observe(document.documentElement, { attributes: true, attributeFilter: ['data-auth-state'] });
  syncState();
})();
