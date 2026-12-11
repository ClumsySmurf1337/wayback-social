/* Layout v2 UI: search-type tabs, results tabs, locked teaser
 * stack, loading skeleton. Loaded after render-rows.js; wraps
 * finishSearch/renderRows (globals from console.js/render-rows.js)
 * to learn total-vs-shown, and observes the Search button for the
 * skeleton. No locked data ever enters the DOM: the locked stack
 * is blurred placeholder bars + a count + a pricing CTA.
 * Deleted/Live tabs filter on data-status, which is a real live
 * verdict only when one was checked — otherwise "unknown", and
 * the tab says so instead of inventing a count. */
(function () {
  "use strict";
  var lastTotal = 0, lastShown = 0, activeTab = "all", inFinish = false;

  // --- pure helpers (unit-tested in results-tabs.test.js) ---
  function tabCounts(statuses) {
    var c = { all: statuses.length, deleted: 0, live: 0, unknown: 0 };
    statuses.forEach(function (s) {
      if (s === "deleted") c.deleted += 1;
      else if (s === "live") c.live += 1;
      else c.unknown += 1;
    });
    return c;
  }
  function lockedCount(total, shown, tier) {
    if (tier !== "free") return 0;
    return Math.max(0, (total || 0) - (shown || 0));
  }
  function rowVisible(status, tab, tier) {
    if (tab === "all" || tab === "network") return true;
    if (tab === "deleted") return tier !== "free" && status === "deleted";
    if (tab === "live") return status === "live";
    return true;
  }
  var api = { tabCounts: tabCounts, lockedCount: lockedCount, rowVisible: rowVisible };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
  if (typeof document === "undefined") return;
  window.WS_RESULTS_TABS = api;
  function $(id) { return document.getElementById(id); }
  function tier() {
    try { return (typeof currentTier === "function" && currentTier()) || "free"; }
    catch (e) { return "free"; }
  }

  // --- search-type tabs (Handle | Post URL | Keyword) ---
  function selectSearchTab(name) {
    ["handle", "url", "keyword"].forEach(function (n) {
      var panel = $("tab-" + n), btn = $("stab-" + n);
      if (panel) panel.hidden = n !== name;
      if (btn) btn.setAttribute("aria-selected", n === name ? "true" : "false");
    });
    // A hidden field must not steer the search: clear the inputs
    // of the tabs not selected (console.js reads all three).
    if (name !== "url" && $("post-url")) $("post-url").value = "";
    if (name !== "keyword" && $("keyword")) $("keyword").value = "";
  }
  document.querySelectorAll("[data-search-tab]").forEach(function (btn) {
    btn.addEventListener("click", function () { selectSearchTab(btn.dataset.searchTab); });
  });
  // Dashboard re-run / presets may pre-fill post-url or keyword.
  if ($("post-url") && $("post-url").value) selectSearchTab("url");
  else if ($("keyword") && $("keyword").value) selectSearchTab("keyword");

  // Paid tiers start at a useful limit, not the free default.
  try {
    var lim = $("limit"), caps = (typeof currentCaps === "function") && currentCaps();
    if (lim && caps && tier() !== "free" && Number(lim.value) <= 10)
      lim.value = Math.min(caps.archive_limit, 250);
  } catch (e) {}

  // --- locked stack ---
  function renderLocked(extra) {
    var box = $("locked-stack"); if (!box) return;
    var n = lockedCount(lastTotal, lastShown, tier()) + (extra || 0);
    if (!n) { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false;
    box.innerHTML =
      '<div class="locked-stack"><div class="locked-rows" aria-hidden="true">' +
      "<div></div><div></div><div></div></div>" +
      '<div class="locked-card"><p>+' + n + " more captures · Deleted-post check · All 14 networks</p>" +
      '<a class="btn" href="pricing.html" style="text-decoration:none">Starter $9 once / 7-day free trial</a></div></div>';
  }

  // --- results tabs ---
  function rows() {
    return Array.prototype.slice.call(
      document.querySelectorAll("#results tbody tr:not(.net-group)"));
  }
  function applyTab(tab) {
    activeTab = tab;
    var t = tier(), list = rows();
    document.querySelectorAll("#results tbody tr.net-group").forEach(function (g) { g.remove(); });
    list.forEach(function (tr) {
      tr.hidden = !rowVisible(tr.dataset.status || "unknown", tab, t);
    });
    if (tab === "network" && list.length) {
      var seen = {};
      list.forEach(function (tr) {
        var net = tr.dataset.network || "network";
        if (seen[net]) return; seen[net] = true;
        var g = document.createElement("tr"); g.className = "net-group";
        var name = (typeof NETWORKS !== "undefined" && NETWORKS[net]) ? NETWORKS[net].name : net;
        var count = list.filter(function (r) { return (r.dataset.network || "") === net; }).length;
        g.innerHTML = "<td colspan=\"5\">" + name + " — " + count + " shown</td>";
        tr.parentNode.insertBefore(g, tr);
      });
    }
    var note = $("results-tab-note");
    if (note) {
      var c = tabCounts(list.map(function (r) { return r.dataset.status || "unknown"; }));
      note.textContent =
        tab === "deleted" && t === "free"
          ? "Deleted-post check is a Starter feature — the count is checked live, never guessed."
          : (tab === "deleted" || tab === "live") && c.unknown === c.all && c.all
            ? "Live/deleted status hasn't been checked for these captures yet — run the deleted-diff on Research tools."
            : "";
    }
    document.querySelectorAll("#results-tabs button").forEach(function (b) {
      b.setAttribute("aria-selected", b.dataset.tab === tab ? "true" : "false");
    });
    renderLocked(tab === "deleted" && t === "free" ? 1 : 0);
  }
  function renderTabs() {
    var bar = $("results-tabs"); if (!bar) return;
    var list = rows(), broad = $("broad-results");
    var hasBroad = broad && broad.innerHTML.trim().length > 0;
    if (!list.length && !hasBroad) { bar.hidden = true; renderLocked(0); return; }
    var c = tabCounts(list.map(function (r) { return r.dataset.status || "unknown"; }));
    var nets = {};
    list.forEach(function (r) { if (r.dataset.network) nets[r.dataset.network] = true; });
    var t = tier();
    var defs = [
      ["all", "All (" + (list.length || lastShown) + ")"],
      ["deleted", "Deleted" + (t === "free" ? " 🔒" : " (" + c.deleted + ")")],
      ["live", "Live (" + c.live + ")"],
      ["network", "By network (" + Math.max(Object.keys(nets).length, hasBroad ? 1 : 0) + ")"],
    ];
    bar.hidden = false;
    bar.innerHTML = defs.map(function (d) {
      return '<button type="button" role="tab" data-tab="' + d[0] +
        '" aria-selected="' + (d[0] === activeTab) + '">' + d[1] + "</button>";
    }).join("") + '<span id="results-tab-note" class="muted" style="align-self:center"></span>';
    bar.querySelectorAll("button").forEach(function (b) {
      b.addEventListener("click", function () { applyTab(b.dataset.tab); });
    });
    applyTab(hasBroad && !list.length ? "network" : activeTab);
  }

  // --- seams: learn total/shown, refresh tabs after each render ---
  if (typeof finishSearch === "function") {
    var origFinish = finishSearch;
    finishSearch = function (r, rs, limit, meta) {
      lastTotal = (r || []).length;
      lastShown = Math.min(lastTotal, limit || lastTotal);
      inFinish = true;
      try { origFinish(r, rs, limit, meta); } finally { inFinish = false; }
      renderTabs();
    };
  }
  if (typeof renderRows === "function") {
    var origRender = renderRows;
    renderRows = function (r, sources) {
      origRender(r, sources);
      lastShown = (r || []).length;
      if (!inFinish) lastTotal = lastShown;
      renderTabs();
    };
  }
  // Broad search renders into #broad-results without finishSearch.
  if (typeof MutationObserver !== "undefined" && $("broad-results")) {
    new MutationObserver(function () {
      var broad = $("broad-results");
      if (broad && broad.innerHTML.trim()) {
        lastShown = document.querySelectorAll("#broad-results tbody tr").length;
        lastTotal = lastShown;
        renderTabs();
      }
    }).observe($("broad-results"), { childList: true });
  }

  // --- loading skeleton + button spinner ---
  var go = $("go"), skel = $("search-skeleton");
  if (go && typeof MutationObserver !== "undefined") {
    new MutationObserver(function () {
      var searching = go.disabled;
      go.classList.toggle("searching", searching);
      go.textContent = searching ? "Searching…" : "Search archive";
      if (skel) skel.hidden = !searching;
    }).observe(go, { attributes: true, attributeFilter: ["disabled"] });
  }
})();
