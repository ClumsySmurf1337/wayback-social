/* Layout v2 UI: search-type tabs, results tabs, locked teaser
 * stack, loading skeleton. Loaded after render-rows.js; wraps
 * finishSearch/renderRows (globals from console.js/render-rows.js)
 * to learn total-vs-shown, and observes the Search button for the
 * skeleton. No locked data ever enters the DOM: the locked stack
 * is blurred placeholder bars + a count + a pricing CTA.
 * Deleted/Live tabs filter on data-status, which is a real live
 * verdict only when one was checked — otherwise "unknown", and
 * the tab says so instead of inventing a count. Facet chips
 * (network/status/year) likewise count and filter only the rows
 * actually shown — locked captures never enter the counts. */
(function () {
  "use strict";
  var lastTotal = 0, lastShown = 0, activeTab = "all", inFinish = false;
  // Deleted-tab live check (#117): Starter+ main search checks the
  // newest LIVE_CHECK_TOP unique posts so Deleted/Live populate
  // without running diff. State: idle|checking|done|unavailable.
  var LIVE_CHECK_TOP = 25;
  var liveCheckState = "idle", liveCheckGen = 0, liveCheckedCount = 0;
  var activeFacets = { network: null, status: null, year: null };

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
  // Facets: items are {network, status, year}; missing/empty
  // values are not counted. In facetMatch a null/empty active
  // value passes everything (no filter on that facet).
  var FACETS = ["network", "status", "year"];
  function facetCounts(items) {
    var c = { network: {}, status: {}, year: {} };
    (items || []).forEach(function (it) {
      if (!it) return;
      FACETS.forEach(function (k) {
        var v = it[k];
        if (v === null || v === undefined || v === "") return;
        v = String(v); c[k][v] = (c[k][v] || 0) + 1;
      });
    });
    return c;
  }
  function facetMatch(item, active) {
    if (!active) return true;
    return FACETS.every(function (k) {
      var a = active[k];
      if (a === null || a === undefined || a === "") return true;
      return !!item && String(item[k] || "") === String(a);
    });
  }
  // Arrow/Home/End navigation for a tablist (WAI-ARIA tabs pattern):
  // returns the index to activate+focus, or -1 for other keys.
  function nextTabIndex(key, index, count) {
    if (!count) return -1;
    if (key === "ArrowRight") return (index + 1) % count;
    if (key === "ArrowLeft") return (index - 1 + count) % count;
    if (key === "Home") return 0;
    if (key === "End") return count - 1;
    return -1;
  }
  var api = { tabCounts: tabCounts, nextTabIndex: nextTabIndex, lockedCount: lockedCount, rowVisible: rowVisible,
    facetCounts: facetCounts, facetMatch: facetMatch };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
  if (typeof document === "undefined") return;
  window.WS_RESULTS_TABS = api;
  function $(id) { return document.getElementById(id); }
  // New search: stale tabs/facets/locked teaser/stats from the
  // previous search must not sit over (or filter) the next one.
  // console.js search() and modes.js searchBroad() call this
  // before fetching; renderTabs() also resets the active tab.
  function clearResults() {
    lastTotal = 0; lastShown = 0; activeTab = "all";
    liveCheckGen += 1; liveCheckState = "idle"; liveCheckedCount = 0;
    activeFacets = { network: null, status: null, year: null };
    ["results-tabs", "facet-chips", "locked-stack"].forEach(function (id) {
      var el = $(id); if (el) { el.innerHTML = ""; el.hidden = true; }
    });
    var broad = $("broad-results"); if (broad) broad.innerHTML = "";
    var tb = document.querySelector("#results tbody");
    if (tb) tb.innerHTML = "";
    var res = $("results"); if (res) res.hidden = true;
    var act = $("actions"); if (act) act.hidden = true;
    var stats = $("stats"); if (stats) stats.innerHTML = "";
  }
  api.clearResults = clearResults;
  function tier() {
    try { return (typeof currentTier === "function" && currentTier()) || "free"; }
    catch (e) { return "free"; }
  }

  // --- search-type tabs (Handle | Post URL | Keyword) ---
  function selectSearchTab(name) {
    ["handle", "url", "keyword"].forEach(function (n) {
      var panel = $("tab-" + n), btn = $("stab-" + n);
      if (panel) panel.hidden = n !== name;
      if (btn) { btn.setAttribute("aria-selected", n === name ? "true" : "false");
        btn.tabIndex = n === name ? 0 : -1; }
    });
    // A hidden field must not steer the search: clear the inputs
    // of the tabs not selected (console.js reads all three).
    var st = $("status"); if (st) st.textContent = "";
    if (name !== "url" && $("post-url")) $("post-url").value = "";
    if (name !== "keyword" && $("keyword")) $("keyword").value = "";
  }
  var searchTabs = Array.prototype.slice.call(
    document.querySelectorAll("[data-search-tab]"));
  searchTabs.forEach(function (btn, i) {
    btn.addEventListener("click", function () { selectSearchTab(btn.dataset.searchTab); });
    btn.addEventListener("keydown", function (e) {
      var j = nextTabIndex(e.key, i, searchTabs.length);
      if (j < 0) return;
      e.preventDefault();
      selectSearchTab(searchTabs[j].dataset.searchTab); searchTabs[j].focus();
    });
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
    // `extra` (free Deleted tab) shows the card to advertise the
    // check; it must not inflate the capture count — "+1 more
    // captures" when nothing is locked is a made-up number.
    var n = lockedCount(lastTotal, lastShown, tier());
    if (!n && !extra) { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false;
    box.innerHTML =
      '<div class="locked-stack"><div class="locked-rows" aria-hidden="true">' +
      "<div></div><div></div><div></div></div>" +
      '<div class="locked-card"><p>' +
      (n ? "+" + n + " more captures · " : "") +
      "Deleted-post check · All 14 networks</p>" +
      '<a class="btn btn-primary" href="pricing.html" style="text-decoration:none">Starter $9 once / 7-day free trial</a></div></div>';
  }

  // --- results tabs ---
  function rows() {
    return Array.prototype.slice.call(
      document.querySelectorAll("#results tbody tr:not(.net-group)"));
  }
  function rowItem(tr) {
    return { network: tr.dataset.network || "",
      status: tr.dataset.status || "unknown", year: tr.dataset.year || "" };
  }
  // Facet chips: single-select per facet (click again to clear
  // that facet), combined with the tab filter in applyTab.
  // Counts come from the shown rows only. The "deleted" status
  // chip is omitted on free, matching the locked Deleted tab —
  // its count/verdict is never revealed or filterable there.
  function renderFacets(list) {
    var box = $("facet-chips"); if (!box) return;
    box.innerHTML = "";
    if (!list.length) { box.hidden = true; return; }
    var counts = facetCounts(list.map(rowItem)), t = tier();
    if (t === "free") { delete counts.status.deleted; activeFacets.status =
      activeFacets.status === "deleted" ? null : activeFacets.status; }
    var labels = { network: "Network", status: "Status", year: "Year" };
    FACETS.forEach(function (k) {
      var vals = Object.keys(counts[k]).sort(function (a, b) {
        return k === "year" ? b.localeCompare(a)
          : counts[k][b] - counts[k][a] || a.localeCompare(b);
      });
      if (!vals.length) return;
      var lab = document.createElement("span");
      lab.className = "facet-label"; lab.textContent = labels[k]; box.appendChild(lab);
      vals.forEach(function (v) {
        var name = k === "network" && typeof NETWORKS !== "undefined" && NETWORKS[v]
          ? NETWORKS[v].name : v.charAt(0).toUpperCase() + v.slice(1);
        var b = document.createElement("button");
        b.type = "button"; b.dataset.facet = k; b.dataset.value = v;
        b.setAttribute("aria-pressed", activeFacets[k] === v ? "true" : "false");
        b.textContent = name + " (" + counts[k][v] + ")";
        b.addEventListener("click", function () {
          activeFacets[k] = activeFacets[k] === v ? null : v;
          renderFacets(rows()); applyTab(activeTab);
        });
        box.appendChild(b);
      });
    });
    if (FACETS.some(function (k) { return activeFacets[k]; })) {
      var clear = document.createElement("button");
      clear.type = "button"; clear.className = "facet-clear";
      clear.textContent = "Clear filters ×";
      clear.addEventListener("click", function () {
        activeFacets = { network: null, status: null, year: null };
        renderFacets(rows()); applyTab(activeTab);
      });
      box.appendChild(clear);
    }
    box.hidden = !box.children.length;
  }
  function applyTab(tab) {
    activeTab = tab;
    var t = tier(), list = rows();
    document.querySelectorAll("#results tbody tr.net-group").forEach(function (g) { g.remove(); });
    list.forEach(function (tr) {
      tr.hidden = !(rowVisible(tr.dataset.status || "unknown", tab, t) &&
        facetMatch(rowItem(tr), activeFacets));
    });
    var visible = list.filter(function (tr) { return !tr.hidden; });
    if (tab === "network" && visible.length) {
      var seen = {};
      visible.forEach(function (tr) {
        var net = tr.dataset.network || "network";
        if (seen[net]) return; seen[net] = true;
        var g = document.createElement("tr"); g.className = "net-group";
        var name = (typeof NETWORKS !== "undefined" && NETWORKS[net]) ? NETWORKS[net].name : net;
        var count = visible.filter(function (r) { return (r.dataset.network || "") === net; }).length;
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
          : (tab === "deleted" || tab === "live") && liveCheckState === "checking"
            ? "Checking the newest " + LIVE_CHECK_TOP + " unique posts live…"
            : (tab === "deleted" || tab === "live") && liveCheckState === "done"
              ? "Checked the newest " + liveCheckedCount + " unique post(s) live; older captures are not checked (unknown is never counted as deleted). Run deleted diff on Research tools for a deeper check."
              : (tab === "deleted" || tab === "live") && c.unknown === c.all && c.all
                ? "Live/deleted status hasn't been checked for these captures — run a single-network search (Starter+ checks automatically) or the deleted-diff on Research tools."
                : list.length && !visible.length
                  ? "No shown captures match these filters — clear a filter or pick All to see the captures again. The search itself still found them."
                  : "";
    }
    document.querySelectorAll("#results-tabs button").forEach(function (b) {
      b.setAttribute("aria-selected", b.dataset.tab === tab ? "true" : "false");
      b.tabIndex = b.dataset.tab === tab ? 0 : -1;
    });
    renderLocked(tab === "deleted" && t === "free" ? 1 : 0);
  }
  function renderTabs() {
    var bar = $("results-tabs"); if (!bar) return;
    activeTab = "all"; // fresh results start on All, never a stale tab
    var list = rows(), broad = $("broad-results");
    var hasBroad = broad && broad.innerHTML.trim().length > 0;
    // New results: stale facet picks must not hide fresh rows.
    activeFacets = { network: null, status: null, year: null };
    if (!list.length && !hasBroad) {
      bar.hidden = true; renderFacets([]); renderLocked(0); return;
    }
    var c = tabCounts(list.map(function (r) { return r.dataset.status || "unknown"; }));
    var nets = {};
    list.forEach(function (r) { if (r.dataset.network) nets[r.dataset.network] = true; });
    var t = tier();
    var broadOnly = hasBroad && !list.length;
    var defs = [
      ["all", "All (" + (list.length || lastShown) + ")"],
      ["deleted", "Deleted" + (t === "free" ? " 🔒"
        : broadOnly ? " (not checked)"
        : liveCheckState === "checking" ? " (checking…)"
        : " (" + c.deleted + ")")],
      ["live", "Live" + (broadOnly ? " (not checked)" : " (" + c.live + ")")],
      ["network", "By network (" + Math.max(Object.keys(nets).length, hasBroad ? 1 : 0) + ")"],
    ];
    bar.hidden = false;
    bar.innerHTML = defs.map(function (d) {
      return '<button type="button" role="tab" id="rtab-' + d[0] +
        '" data-tab="' + d[0] + '" aria-controls="results broad-results"' +
        ' tabindex="' + (d[0] === activeTab ? "0" : "-1") +
        '" aria-selected="' + (d[0] === activeTab) + '">' + d[1] + "</button>";
    }).join("") + '<span id="results-tab-note" class="muted" style="align-self:center"></span>';
    var resultTabs = Array.prototype.slice.call(bar.querySelectorAll("button"));
    resultTabs.forEach(function (b, i) {
      b.addEventListener("click", function () { applyTab(b.dataset.tab); });
      b.addEventListener("keydown", function (e) {
        var j = nextTabIndex(e.key, i, resultTabs.length);
        if (j < 0) return;
        e.preventDefault();
        applyTab(resultTabs[j].dataset.tab); resultTabs[j].focus();
      });
    });
    renderFacets(list); // broad-only results have no facet rows
    applyTab(hasBroad && !list.length ? "network" : activeTab);
  }

  // Live-check the newest unique posts among shown rows (#117).
  // Paid only (server gate in /api/live-check is authoritative);
  // free keeps the locked tab. Verdicts land on dataset.status +
  // the status cell; unknown stays unknown, never deleted.
  function maybeLiveCheck() {
    var list = rows();
    if (!list.length || tier() === "free" ||
        !(typeof window !== "undefined" && window.WS_LIVE_CHECK)) {
      liveCheckState = "idle"; return;
    }
    var seen = {}, urls = [];
    list.forEach(function (tr) {
      var a = tr.querySelector && tr.querySelector("td:nth-child(2) a");
      var u = a && a.getAttribute("href");
      if (u && /^https?:\/\//.test(u) && !seen[u] &&
          urls.length < LIVE_CHECK_TOP) { seen[u] = 1; urls.push(u); }
    });
    if (!urls.length) { liveCheckState = "idle"; return; }
    var gen = ++liveCheckGen;
    liveCheckState = "checking"; liveCheckedCount = urls.length;
    renderTabs();
    window.WS_LIVE_CHECK.checkLive(urls).then(function (verdicts) {
      if (gen !== liveCheckGen) return; // newer search owns the DOM
      rows().forEach(function (tr) {
        var a = tr.querySelector && tr.querySelector("td:nth-child(2) a");
        var u = a && a.getAttribute("href");
        var v = u && verdicts.get(u);
        if (!v || !v.live_verdict || v.live_verdict === "unknown") return;
        tr.dataset.status = v.live_verdict;
        var cell = tr.querySelector && tr.querySelector("td:nth-child(4)");
        if (cell) cell.innerHTML = v.live_verdict === "deleted"
          ? '<span class="badge rounded-pill text-bg-danger">No longer live — preserved copy</span>'
          : "Live";
      });
      liveCheckState = "done";
      renderTabs();
    }).catch(function () {
      if (gen !== liveCheckGen) return;
      liveCheckState = "unavailable"; renderTabs();
    });
  }
  api.maybeLiveCheck = maybeLiveCheck;
  api.LIVE_CHECK_TOP = LIVE_CHECK_TOP;

  // --- seams: learn total/shown, refresh tabs after each render ---
  if (typeof finishSearch === "function") {
    var origFinish = finishSearch;
    finishSearch = function (r, rs, limit, meta) {
      lastTotal = (r || []).length;
      lastShown = Math.min(lastTotal, limit || lastTotal);
      inFinish = true;
      try { origFinish(r, rs, limit, meta); } finally { inFinish = false; }
      renderTabs();
      maybeLiveCheck();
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
      } else if (broad && !rows().length) {
        renderTabs(); // cleared for a new search: hide stale tabs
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
