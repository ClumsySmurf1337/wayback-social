/* Dashboard cloud-pack listing. Account-first: asks
 * /api/packs-list with the Clerk session token; downloads via
 * POST /api/packs-download {sha256} (ZIP streamed via R2 binding).
 * Honest states: signed out, no plan linked, R2 not configured
 * (503), empty list — never invented packs. Pure helpers exported
 * for packs-ui.test.js. */
(function () {
  "use strict";
  function formatBytes(n) {
    if (!Number.isFinite(n) || n < 0) return "—";
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    return (n / (1024 * 1024)).toFixed(1) + " MB";
  }
  function packLine(p) {
    var up = new Date(p.uploaded_at * 1000).toISOString().slice(0, 10);
    var exp = new Date(p.expires_at * 1000).toISOString().slice(0, 10);
    return "Pack " + String(p.sha256).slice(0, 8) + "… · " + formatBytes(p.size) +
      " · uploaded " + up + (p.expired ? " · expired " + exp : " · kept until " + exp);
  }
  var api = { formatBytes: formatBytes, packLine: packLine };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
  if (typeof document === "undefined") return;
  window.WS_PACKS_UI = api;
  var box = document.getElementById("packs-list");
  if (!box) return;
  var note = document.getElementById("packs-note");
  var loadedFor = null;

  function say(text) { if (note) note.textContent = text; }
  function quotaText(data) {
    var q = (data && data.quota) || data || {};
    var A = window.WS_AUTH;
    var admin = q.unlimited || q.included == null ||
      (A && A.pass && A.pass() && A.pass().kind === "admin_grant");
    return admin
      ? "Admin access — uploads not capped (" + q.used + " this month)."
      : "Uploads this month: " + q.used + " of " + q.included + ".";
  }
  function render(data) {
    box.innerHTML = "";
    if (!data.packs || !data.packs.length) {
      say("No cloud packs yet. Evidence packs you upload from Research tools will list here. " + quotaText(data));
      return;
    }
    say(quotaText(data));
    data.packs.forEach(function (p) {
      var row = document.createElement("p");
      row.textContent = packLine(p) + " ";
      if (!p.expired) {
        var btn = document.createElement("button");
        btn.className = "btn btn-outline-secondary btn2"; btn.textContent = "Download";
        btn.onclick = function () { download(p.sha256, btn); };
        row.appendChild(btn);
      }
      box.appendChild(row);
    });
  }
  function download(sha256, btn) {
    btn.disabled = true; btn.textContent = "Preparing…";
    window.WS_AUTH.getSessionToken().then(function (token) {
      return fetch("/api/packs-download", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ sha256: sha256 }),
      });
    }).then(function (res) {
        if (!res.ok) return res.json().then(function (d) {
          throw new Error(d.error || "unknown error"); });
        return res.blob();
      }).then(function (blob) {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "evidence-pack-" + sha256.slice(0, 8) + ".zip";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      }).catch(function (e) { say("Download unavailable: " + (e && e.message ? e.message : "network error")); })
      .then(function () { btn.disabled = false; btn.textContent = "Download"; });
  }
  function load() {
    var A = window.WS_AUTH;
    if (!A || !A._state().user) {
      loadedFor = null; box.innerHTML = "";
      say("Sign in to see cloud packs saved to your plan.");
      return;
    }
    if (loadedFor === A._state().user.id) return;
    loadedFor = A._state().user.id;
    say("Loading your cloud packs…");
    A.getSessionToken().then(function (token) {
      return fetch("/api/packs-list", { headers: { Authorization: "Bearer " + token } });
    }).then(function (res) { return res.json().then(function (d) { return { ok: res.ok, d: d }; }); })
      .then(function (r) {
        if (r.ok) render(r.d);
        else if (r.d.linked === false) {
          var eff = A.effectiveTier ? A.effectiveTier() : "free";
          say(eff && eff !== "free"
            ? "Cloud packs are still linking to your plan — refresh in a moment."
            : "No paid plan on this account yet — cloud packs follow your plan. See Pricing.");
        }
        else say("Cloud packs unavailable: " + (r.d.error || "unknown error"));
      }).catch(function () { say("Cloud packs unavailable — network error."); });
  }
  if (window.WS_AUTH && window.WS_AUTH._onChange) window.WS_AUTH._onChange(load);
  load();
})();
