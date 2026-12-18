/* TailAdmin-style dashboard motion on the Bootstrap stack:
 * KPI count-up, evidence progress bar, real-history sparkline.
 * No fake data: numbers come from the rendered tiles, the bar from
 * the evidence tile (used/included), the sparkline from this
 * browser's real search history (ws_history captures). Respects
 * prefers-reduced-motion (values set instantly, no animation). */
(function () {
  "use strict";
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function countUp(el) {
    var m = /^(\d[\d,]*)(?:\s*\/\s*(\d[\d,]*))?$/.exec(el.textContent.trim());
    if (!m || reduced) return;
    var target = parseInt(m[1].replace(/,/g, ""), 10);
    var suffix = m[2] ? " / " + m[2] : "";
    if (!target) return;
    var start = null;
    function step(ts) {
      if (!start) start = ts;
      var p = Math.min(1, (ts - start) / 700);
      el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3))).toLocaleString() + suffix;
      if (p < 1) requestAnimationFrame(step);
      else el.textContent = target.toLocaleString() + suffix;
    }
    requestAnimationFrame(step);
  }
  function evidenceBar(usage) {
    var old = document.getElementById("evidence-progress");
    if (old) old.remove();
    var tiles = usage.querySelectorAll("div");
    for (var i = 0; i < tiles.length; i++) {
      if (!/evidence/.test(tiles[i].textContent)) continue;
      var m = /(\d+)\s*\/\s*(\d+)/.exec(tiles[i].textContent);
      if (!m || !parseInt(m[2], 10)) return;
      var pct = Math.min(100, Math.round(100 * parseInt(m[1], 10) / parseInt(m[2], 10)));
      var wrap = document.createElement("div");
      wrap.id = "evidence-progress";
      wrap.innerHTML = '<div class="progress" role="progressbar" aria-label="Evidence reports used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><div class="progress-bar" style="width:' + (reduced ? pct : 0) + '%"></div></div>' +
        '<p class="muted">Evidence reports: ' + m[1] + " of " + m[2] + " used</p>";
      var host = document.getElementById("evidence-target");
      if (host) { host.innerHTML = ""; host.appendChild(wrap); } else usage.after(wrap);
      if (!reduced) requestAnimationFrame(function () {
        wrap.querySelector(".progress-bar").style.transition = "width .7s ease";
        wrap.querySelector(".progress-bar").style.width = pct + "%";
      });
      return;
    }
  }
  function sparkline() {
    var host = document.getElementById("history-sparkline");
    if (!host) return;
    var history = [];
    try { history = JSON.parse(localStorage.getItem("ws_history") || "[]"); } catch (e) {}
    var vals = history.slice(0, 14).reverse().map(function (h) { return Number(h.captures) || 0; });
    if (vals.length < 2) { host.innerHTML = '<p class="muted">Captures per search will chart here after a few searches on this device.</p>'; return; }
    var max = Math.max.apply(null, vals.concat([1])), w = 560, h = 160;
    var pts = vals.map(function (v, i) {
      return (i * (w / (vals.length - 1))).toFixed(1) + "," + (h - 4 - (v / max) * (h - 10)).toFixed(1);
    }).join(" ");
    var area = "0," + h + " " + pts + " " + w + "," + h;
    host.innerHTML =
      '<svg class="sparkline" viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none" role="img" aria-label="Captures per recent search: ' + vals.join(", ") + '">' +
      '<polygon points="' + area + '" fill="var(--brand-accent)" opacity="0.14"/>' +
      '<polyline points="' + pts + '" fill="none" stroke="var(--brand-accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>' +
      '<text x="2" y="14">' + max + '</text><text x="2" y="' + (h - 4) + '">0</text>' +
      '<text x="2" y="' + h + '"></text></svg>' +
      '<p class="muted">Captures per search (y-axis 0–' + max + ') · last ' + vals.length + ' searches, oldest to newest</p>';
  }
  function enhance() {
    var usage = document.getElementById("usage");
    if (usage && usage.children.length) {
      usage.querySelectorAll("b").forEach(countUp);
      evidenceBar(usage);
    }
    sparkline();
  }
  document.addEventListener("DOMContentLoaded", function () {
    var usage = document.getElementById("usage");
    if (usage) new MutationObserver(enhance).observe(usage, { childList: true });
    enhance();
  });
})();
