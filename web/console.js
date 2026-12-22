/* wayback-social web console — search, tiers, licence, checkout.
 * Extracted from index.html so the page stays a thin shell;
 * branding lives in branding.js, config in config.js, licence
 * verification in licence.js. No build step.
 */
// Every pattern is queried against EVERY archive source that
// answers URL-prefix listings (Wayback CDX, Arquivo.pt CDX, Common
// Crawl) — "all networks" means all sources x all 14 networks,
// plus live feeds where a network publishes one. Patterns mirror
// wayback_social/networks.py (tests/test_all_networks_sources.py).
const NETWORKS = {
  x:{name:"X / Twitter",patterns:["https://twitter.com/{id}/status/*","https://x.com/{id}/status/*","https://mobile.twitter.com/{id}/status/*"],coverage:"good"},
  instagram:{name:"Instagram",patterns:["https://www.instagram.com/{id}/p/*","https://www.instagram.com/{id}/reel/*","https://www.instagram.com/{id}/reels/*","https://www.instagram.com/{id}/*"],coverage:"moderate"},
  facebook:{name:"Facebook",patterns:["https://www.facebook.com/{id}/posts/*","https://www.facebook.com/{id}/videos/*","https://www.facebook.com/{id}/photos/*","https://www.facebook.com/{id}/*","https://m.facebook.com/{id}/*"],coverage:"moderate"},
  tiktok:{name:"TikTok",patterns:["https://www.tiktok.com/@{id}/video/*","https://www.tiktok.com/@{id}/photo/*","https://www.tiktok.com/@{id}/*"],coverage:"moderate"},
  youtube:{name:"YouTube",patterns:["https://www.youtube.com/@{id}/*","https://www.youtube.com/channel/{id}/*","https://www.youtube.com/c/{id}/*","https://www.youtube.com/user/{id}/*"],coverage:"moderate"},
  reddit:{name:"Reddit",patterns:["https://www.reddit.com/user/{id}/*","https://old.reddit.com/user/{id}/*"],coverage:"good"},
  linkedin:{name:"LinkedIn",patterns:["https://www.linkedin.com/in/{id}/*","https://www.linkedin.com/posts/{id}*","https://www.linkedin.com/company/{id}/*"],coverage:"poor"},
  threads:{name:"Threads",patterns:["https://www.threads.com/@{id}/post/*","https://www.threads.com/@{id}/*","https://www.threads.net/@{id}/post/*","https://www.threads.net/@{id}/*"],coverage:"moderate"},
  bluesky:{name:"Bluesky",patterns:["https://bsky.app/profile/{id}/post/*","https://bsky.app/profile/{id}/*"],coverage:"good"},
  mastodon:{name:"Mastodon",patterns:["https://mastodon.social/@{id}/*"],coverage:"good"},
  pinterest:{name:"Pinterest",patterns:["https://www.pinterest.com/{id}/*"],coverage:"poor"},
  tumblr:{name:"Tumblr",patterns:["https://{id}.tumblr.com/post/*","https://www.tumblr.com/{id}/*","https://{id}.tumblr.com/*"],coverage:"moderate"},
  twitch:{name:"Twitch",patterns:["https://www.twitch.tv/{id}/videos/*","https://www.twitch.tv/{id}/clips/*","https://www.twitch.tv/{id}/*"],coverage:"moderate"},
  medium:{name:"Medium",patterns:["https://medium.com/@{id}/*","https://{id}.medium.com/*"],coverage:"poor"},
};
const cfg = window.WAYBACK_SOCIAL_CONFIG;
const $ = id => document.getElementById(id);
// CDX transport lives in console-fetch.js now (loaded before this
// file): cdxBase / cdxUrl / ensureSearchToken / fetchPattern /
// fetchSingle are window globals from there. This file keeps the
// search orchestration, tiers, licence and rendering.
// The job of the search currently being rendered. A new search
// abandons the previous one (see search()): its waitForResume()
// resolves false so it stops waiting and never overwrites the new
// search's results. modes.js (broad search) shares this variable.
let activeJob = null;
const sel = $("network");
if (sel) {
  // Plain network names only (John, 2026-12-11: no archive-quality
  // labels in the dropdown) + an "All networks" option that drives
  // the broad search (tier-capped: Free slim preview, Pro all 14).
  const isHomeSearch = document.body && document.body.getAttribute && document.body.getAttribute("data-brand-page") === "full";
  if (!isHomeSearch) {
    const all = document.createElement("option");
    all.value = "__all"; all.textContent = "All 14 networks"; sel.appendChild(all);
  }
  for (const [id,n] of Object.entries(NETWORKS)) {
    const o = document.createElement("option"); o.value=id; o.textContent=n.name; sel.appendChild(o);
  }
  // The public entry point starts with one network; the full Dashboard
  // keeps the existing all-networks option and plan-specific limits.
  sel.value = isHomeSearch ? "x" : "__all";
  const broadDefault = $("broad");
  if (broadDefault) broadDefault.checked = !isHomeSearch;
  sel.addEventListener("change", () => {
    const broad = $("broad");
    if (broad) broad.checked = sel.value === "__all";
  });
  const broadEl = $("broad");
  if (broadEl) broadEl.addEventListener("change", () => {
    if (broadEl.checked) sel.value = "__all";
    else if (sel.value === "__all") sel.value = "x";
  });
}
let lastRows = [];
let lastId = ""; // identifier of the last search: the handle, or the
// full post URL in single-post-URL mode — the CSV/JSON exports use
// this, not the handle box (which still holds "jack" after a URL
// search). Set in finishSearch; empty until the first search.
let lastRowsNet = []; // parallel to lastRows: the network each row came from (broad search); null = the selected network
let lastRowsSource = []; // parallel to lastRows: "wayback" | "arquivo" —
// which archive a row came from. A row is never presented as coming
// from the other archive (see web/arquivo.js).
function setLastRows(rows, nets, sources){
  lastRows = rows;
  lastRowsNet = nets || rows.map(()=>null);
  lastRowsSource = sources || rows.map(()=> "wayback");
  // Cross-page rows (web/state.js): the research tools run on
  // research.html, a fresh page load — persist the rows there so the
  // tools see the same captures as this search. Same tab only, never
  // uploaded. finishSearch overwrites this with the search meta.
  if (typeof window !== "undefined" && window.WS_STATE) {
    try { window.WS_STATE.saveRows(lastRows, lastRowsNet, lastRowsSource, {}); } catch (e) {}
  }
}
// The snapshot link for a row, by its source — Arquivo.pt rows link
// to arquivo.pt, Ghostarchive rows to ghostarchive.org/archive/<id>,
// Common Crawl rows to the index record itself, never
// web.archive.org (each source module owns its rule; this is the
// fallback when it failed to load). `extra` is the row's 8th
// column: the Ghostarchive archive id / the Common Crawl crawl id.
function archiveLink(source, ts, orig, extra){
  if (typeof window !== "undefined") {
    if (source === "ghostarchive" && window.WS_GHOSTARCHIVE) {
      return window.WS_GHOSTARCHIVE.archiveLink(source, ts, orig, extra);
    }
    if ((source === "memgator" || source === "live") && window.WS_EXTRA_SOURCES) {
      return window.WS_EXTRA_SOURCES.archiveLink(source, ts, orig, extra);
    }
    if (source === "warp") {
      // Row col 8 is already our own /api/snapshot?s=6 path.
      if (extra && String(extra).indexOf("/api/snapshot?") === 0) {
        var o = (typeof location !== "undefined" && /^https?:$/.test(location.protocol))
          ? location.origin : "https://archivecheck.northforgelabs.dev";
        return o + extra;
      }
      return ownSnapshot("6", ts, orig, extra);
    }
    if (source === "commoncrawl" && window.WS_COMMONCRAWL) {
      return window.WS_COMMONCRAWL.archiveLink(source, ts, orig, extra);
    }
    if (window.WS_ARQUIVO) {
      return window.WS_ARQUIVO.archiveLink(source, ts, orig);
    }
  }

function ownSnapshot(code, ts, orig, extra) {
  var origin = (typeof location !== "undefined" && /^https?:$/.test(location.protocol))
    ? location.origin : "https://archivecheck.northforgelabs.dev";
  var q = "?s=" + code + "&ts=" + encodeURIComponent(ts || "") + "&u=" + encodeURIComponent(orig || "");
  if (extra) q += "&x=" + encodeURIComponent(extra);
  return origin + "/api/snapshot" + q;
}
function snapshotCode(src){return {wayback:"1",arquivo:"2",ghostarchive:"3",commoncrawl:"4",memgator:"5",warp:"6"}[src]||"1";}
  return ownSnapshot("1", ts, orig);
}
// Shared with the osint tools (batch.js, citations.js, evidence-pack.js):
// the rows currently on screen, as CDX row arrays + their networks +
// their sources. On the research page a #source select narrows the
// rows the tools see (the per-source filter, for evidence
// provenance) — the search itself always ran all archives; this
// only filters what citations / the evidence pack below include.
// The homepage has no #source select, so its tools (none — they
// moved) and exports see every row.
if (typeof window !== "undefined") {
  window.WS_CONSOLE = {
    getRows: function(){
      var bundle = { rows: lastRows, nets: lastRowsNet, sources: lastRowsSource };
      var selEl = (typeof document !== "undefined") ? document.getElementById("source") : null;
      var f = selEl ? selEl.value : "all";
      if (f && f !== "all" && window.WS_STATE) {
        return window.WS_STATE.filterBySource(bundle, f);
      }
      return bundle;
    },
    archiveLink: archiveLink,
  };
}
function rowNet(i){ return lastRowsNet[i] || (sel ? sel.value : ""); }
function rowSource(i){ return lastRowsSource[i] || "wayback"; }
function showDlg(t,b){ $("dlgTitle").textContent=t; const el=$("dlgBody"); el.textContent=b; el.innerHTML=el.innerHTML.replace(/Pricing page/g,'<a href="/pricing.html">Pricing page</a>'); $("dlg").showModal(); }
// --- Tier + licence (v1.5) -------------------------------------------
// Caps come from licence.js (PLAN_CAPS mirrors pricing.yaml).
//
// LICENCE LOCKDOWN — DEMO VERIFICATION ONLY. Keys checked here are
// verified locally against a PUBLIC demo secret (licence.js header),
// so a key that passes here proves NOTHING about a purchase. The
// page must never present a demo-verified key as a secure or
// production licence: every place a key is shown says "demo key",
// and the copy says real keys are verified server-side and arrive
// by email after purchase (Paddle webhook -> Ed25519 -> D1 ->
// Resend — not built yet, see docs/storage-auth-plan.md). Do not
// weaken these labels when production verification lands: the demo
// path stays labelled demo, the production path gets its own label.
const LIC = window.WAYBACK_LICENCE;
// True when the tier on screen comes from a locally stored DEMO key:
// the stored tier equals the displayed tier and the demo flag is set
// (verifyLicence sets it; clearLicence removes it). A tier from a
// signed-in linked account (WS_AUTH) is not a demo key.
function isDemoKey(){
  try {
    return localStorage.getItem("ws_licence_demo") === "1"
      && localStorage.getItem("ws_licence_tier") === currentTier();
  } catch(e){ return false; }
}
function currentTier(){
  if (location.pathname === "/" || location.pathname === "/index.html") return "free";
  // Server-resolved tier wins once known (api-auth fetchServerTier /
  // proxy x-archivecheck-tier): localStorage is forgeable display state.
  try { const st = window.WS_API_AUTH && window.WS_API_AUTH.serverTier();
    if (st) return st; } catch(e){}
  // A signed-in account's linked licence counts too (auth.js) — the
  // higher of licence-key tier and linked-account tier gates paid
  // features. Signed out, this is just the licence-key tier.
  try { if (window.WS_AUTH && window.WS_AUTH.effectiveTier) return window.WS_AUTH.effectiveTier(); } catch(e){}
  try { return localStorage.getItem("ws_licence_tier") || "free"; } catch(e){ return "free"; }
}
function currentCaps(){ return LIC.planCaps(currentTier()); }
function applyTier(){
  const tier = currentTier(), caps = currentCaps();
  const demo = isDemoKey();
  const isHome = document.body && document.body.getAttribute && document.body.getAttribute("data-brand-page") === "full";
  const badge = $("tier-badge");
  if (badge) badge.textContent = isHome
    ? `Free search · up to ${caps.archive_limit} captures per search`
    : `${LIC.tierLabel(tier)} plan${demo ? " (demo key)" : ""} · up to ${caps.archive_limit} captures/search (per network in All-networks) · ${caps.find_networks} networks shown`;
  const ll = $("limit-label");
  if (ll) ll.textContent = `Limit (${LIC.tierLabel(tier)}: up to ${caps.archive_limit})`;
  const lim = $("limit");
  if (lim) lim.max = caps.archive_limit;
  const jb = $("json");
  if (jb) jb.disabled = !caps.exports.includes("json");
  const up = $("upgrade-cta"); if (up) up.hidden = tier !== "free";
  const dn = $("date-note");
  if (dn) {
    dn.hidden = tier !== "free";
    if (isHome) dn.textContent = `Free searches cover the last ${cfg.FREE_DATE_RANGE_YEARS} years.`;
  }
  const ls = $("licence-status");
  if (ls && tier !== "free") ls.textContent = demo
    ? `${LIC.tierLabel(tier)} plan preview active on this device.`
    : `${LIC.tierLabel(tier)} plan active on this account.`;
}
async function verifyLicence(){
  const key = $("licence-key").value.trim();
  const st = $("licence-status");
  if (!key) { st.textContent = "Paste a key first."; return; }
  st.textContent = "Checking key…";
  try {
    // verifyAnyKey dispatches DP1 (demo HMAC) vs DP2 (production Ed25519)
    // — the old verifyKey call only accepted DP1, so a real bought key
    // failed here with "malformed key".
    const res = await LIC.verifyAnyKey(key, cfg.LICENCE && cfg.LICENCE.demo_secret);
    if (!res.valid) { st.textContent = "Invalid key: " + res.reason; return; }
    // Only demo (DP1) keys get the demo flag — a real DP2 key is a purchase.
    const isDemo = res.scheme !== "DP2";
    try {
      localStorage.setItem("ws_licence", key);
      localStorage.setItem("ws_licence_tier", res.tier);
      if (isDemo) localStorage.setItem("ws_licence_demo", "1");
      else localStorage.removeItem("ws_licence_demo");
    } catch(e) {}
    st.textContent = isDemo
      ? `Demo key accepted — ${LIC.tierLabel(res.tier)} tier preview unlocked on this device only. This is NOT a purchase: demo keys are checked locally against a public demo secret and prove nothing about payment.`
      : `Licence active — ${LIC.tierLabel(res.tier)} tier unlocked on this device. Verified against the production public key. When you search, the key is sent only to our own server (as a header) so it can apply your tier's caps — never to anyone else.`;
    applyTier();
  } catch(e) { st.textContent = "Verification failed: " + e.message; }
}
function clearLicence(){
  try { localStorage.removeItem("ws_licence"); localStorage.removeItem("ws_licence_tier"); localStorage.removeItem("ws_licence_demo"); } catch(e) {}
  $("licence-key").value = "";
  $("licence-status").textContent = "Licence removed — back to the Free tier.";
  applyTier();
}
// --- Local usage + history (v1.5, localStorage only, never uploaded) --
function monthKey(){ const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`; }
function recordUsage(){
  try {
    const k = "ws_usage_" + monthKey();
    const u = JSON.parse(localStorage.getItem(k) || '{"searches":0}');
    u.searches = (u.searches || 0) + 1;
    localStorage.setItem(k, JSON.stringify(u));
  } catch(e) {}
}
function recordHistory(network, handle, captures){
  try {
    const h = JSON.parse(localStorage.getItem("ws_history") || "[]");
    h.unshift({at: new Date().toISOString(), network, handle, captures});
    localStorage.setItem("ws_history", JSON.stringify(h.slice(0, 50)));
  } catch(e) {}
}
// Pricing UI (plans + feature chart) lives in pricing-ui.js now —
// it was extracted so this file stays under the ~500-line ceiling.
// It runs at load right after this file (same globals: cfg, $, showDlg).
// Results rendering (renderRows + finishSearch + the source
// labels) lives in render-rows.js now — extracted so this
// file stays under the ~500-line ceiling. It runs at load
// right after this file (same globals: $, NETWORKS,
// setLastRows, rowSource, archiveLink, recordHistory).
// All-network ("broad") search lives in modes.js (window.WS_MODES),
// loaded after this file — same for the preset picker and the
// search-failure UI. If modes.js fails to load, search() falls back
// to a single-network search and says so.

// WARP exact-URL source (#152/#155): Japanese public-institution
// scope, exact post URL only — never per-handle/keyword/broad.
// Proxy-only (/api/warp); a timeout/5xx throws so the job counts
// it as didn't-answer, never as an answered empty. Public copy
// never names/links the upstream archive.
async function fetchWarpRows(urlPattern, limit, from, to, signal) {
  var u = new URL("/api/warp", location.href);
  u.searchParams.set("url", urlPattern);
  u.searchParams.set("limit", String(limit));
  if (from) u.searchParams.set("from", from);
  if (to) u.searchParams.set("to", to);
  if (window.WS_TURNSTILE) {
    var t = window.WS_TURNSTILE.currentToken();
    if (t) { u.searchParams.set("cf-turnstile-response", t.token);
      if (t.idem) u.searchParams.set("cf-turnstile-idem", t.idem); }
  }
  var ctrl = new AbortController(), timedOut = false;
  var timer = setTimeout(function () { timedOut = true; ctrl.abort(); }, 25000);
  var onAbort = function () { ctrl.abort(); };
  if (signal) {
    if (signal.aborted) ctrl.abort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  try {
    var opts = { signal: ctrl.signal };
    if (window.WS_API_AUTH) {
      opts.headers = await window.WS_API_AUTH.credentialHeaders(
        window.WS_API_AUTH.broadHeaders(false));
    }
    var res = await fetch(u.toString(), opts);
    if (!res.ok) {
      var body = null; try { body = await res.json(); } catch (e) {}
      if (window.WS_API_AUTH) {
        var perr = window.WS_API_AUTH.proxyError(res.status, body, "The index");
        if (perr.gate || perr.rateLimited || perr.suspended) throw perr;
      }
      throw new Error("Part of the index didn't answer — try again.");
    }
    var data = await res.json();
    var rows = (Array.isArray(data) ? data.slice(1) : [])
      .filter(function (r) { return Array.isArray(r) && r.length >= 7; });
    if (window.WS_API_AUTH) window.WS_API_AUTH.noteLocked(res, rows);
    return rows;
  } catch (e) {
    if (timedOut && e && e.name === "AbortError") {
      var err = new Error("Part of the index didn't answer in time — try again.");
      err.name = "TimeoutError"; throw err;
    }
    throw e;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onAbort);
  }
}
function warpSteps(ctx) {
  if (!ctx || !ctx.urlPattern) return []; // exact-URL only
  return [{ label: "Public-institution index — this post",
    run: async function (signal) {
      var rows = await fetchWarpRows(ctx.urlPattern, ctx.limit,
        ctx.from, ctx.to, signal);
      return rows.filter(function (r) { return ctx.addRow(r, "warp"); });
    } }];
}
if (typeof window !== "undefined") {
  window.WS_WARP = { steps: warpSteps, fetchRows: fetchWarpRows };
}
async function searchBroad(id, limit, from, to, clampNote){
  if (window.WS_MODES) { await window.WS_MODES.searchBroad(id, limit, from, to, clampNote); return; }
  $("status").textContent = "All-network search is unavailable right now — try one network at a time.";
}
// fetchPattern / fetchSingle live in console-fetch.js now (see the
// note at the top of this file). search() below calls them as
// before; modes.js fetchPatternTimed wraps fetchPattern the same way.
async function search(){
  let net = sel.value, id=$("handle").value.trim().replace(/^@/,"");
  const kwPanel=$("stab-keyword") && $("stab-keyword").getAttribute && $("stab-keyword").getAttribute("aria-selected")==="true" ? $("tab-keyword") : null;
  if (kwPanel && kwPanel && !($("keyword") && $("keyword").value.trim())) {
    $("status").textContent = "Enter a keyword to search post text (Pro), or switch to the Handle tab.";
    try { $("keyword").focus(); } catch(e) {} return;
  }
  if (kwPanel) id = (($("keyword-handle") && $("keyword-handle").value.trim().replace(/^@/, "")) || "");
  const urlTabEarly = $("stab-url") && $("stab-url").getAttribute &&
    $("stab-url").getAttribute("aria-selected") === "true";
  if (urlTabEarly && !($("post-url") && $("post-url").value.trim())) {
    $("status").textContent = "Paste a post URL to check that one post.";
    try { $("post-url").focus(); } catch(e) {} return;
  }
  if (!kwPanel && !urlTabEarly && !id) {
    $("status").textContent = "Enter a handle to search (or paste a post URL).";
    $("handle").focus();
    return;
  }
  if (window.WS_API_AUTH && window.WS_API_AUTH.fetchServerTier) {
    await window.WS_API_AUTH.fetchServerTier(false); // server tier, not localStorage
  }
  const caps = currentCaps();
  const limit = Math.min(parseInt($("limit").value)||20, caps.archive_limit); // tier cap
  let from=$("from").value.trim(); const to=$("to").value.trim(); // free 2y range enforced server-side in proxies
  // Date inputs must be YYYYMMDD (the date picker writes that format;
  // a hand-typed value is checked here so a bad date never reaches CDX).
  if ((from && !/^\d{8}$/.test(from)) || (to && !/^\d{8}$/.test(to))) {
    $("status").textContent = "From/To dates must be YYYYMMDD (e.g. 20200101) — pick a date from the calendar or clear the field. No search was run.";
    return;
  }
  // Free 2-year clamp, surfaced (#116): the server clamps `from`
  // silently; compute the same floor here, search the clamped
  // range, and say so in the status line. A range ending before
  // the floor can contain nothing — explain, don't fake-empty.
  const typedFrom = from;
  let effFrom = from, clampNote = "";
  if (currentTier() === "free") {
    const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - 2);
    const floor = d.toISOString().slice(0, 10).replace(/-/g, "");
    const floorFmt = floor.slice(0, 4) + "-" + floor.slice(4, 6) + "-" + floor.slice(6, 8);
    if (to && to < floor) {
      $("status").textContent = "That range ends before the Free plan's 2-year window (from " +
        floorFmt + ") — no captures can fall in it. Widen the range, or Starter+ searches all-time. No search was run.";
      return;
    }
    if (!from || from < floor) {
      effFrom = floor; // server clamps; typed range kept for steps
      clampNote = "Free plan range starts " + floorFmt +
        " (last 2 years; all-time is Starter+).";
      const dn = $("date-note");
      if (dn) { dn.hidden = false; dn.textContent = clampNote; }
    }
  }
  // Archive sources (web/arquivo.js). Every search runs ALL archives
  // and merges the results — there is no source picker on the
  // homepage any more (auto-search-all). A #source select only
  // exists on the research page, as a filter on the rows the tools
  // there see, never as a search input — so when it is absent the
  // search is "both".
  const AQ = (typeof window !== "undefined") ? window.WS_ARQUIVO : null;
  if (AQ) AQ.syncSourceUI(); // presets toggle broad programmatically — re-sync the note
  const source = (AQ && $("source")) ? ($("source").value || "both") : "both";
  const keywordEl = $("keyword");
  // Tab-scoped: a stale keyword on another tab never hijacks a
  // handle/URL search, and keyword needs no network/handle.
  const keyword = (kwPanel && AQ && keywordEl && !keywordEl.disabled) ? keywordEl.value.trim() : "";
  const keywordOpts = kwPanel ? { language: ($("keyword-language")||{}).value || "",
    site: (($("keyword-site")||{}).value || "").trim(), type: ($("keyword-type")||{}).value || "" } : {};
  let keywordScope = "";
  if (keyword && window.WS_KEYWORD_QUERY) {
    const parsedKw = window.WS_KEYWORD_QUERY.parseKeywordQuery(keyword, keywordOpts);
    if (parsedKw.error) { $("status").textContent = parsedKw.error + " No search was run."; return; }
    keywordScope = parsedKw.scope;
  }
  if (keyword && !caps.keyword_search) {
    showDlg("Keyword search needs Pro",
      "Keyword full-text search — searching inside archived post text, no network or handle needed — is a Pro feature. Handle search works on every plan. See the Pricing page for Pro.");
    return;
  }
  // Single-post-URL mode (Track K item 2, web/url-mode.js): a pasted
  // post URL searches that one post instead of a whole handle — the
  // network is detected from the link, exactly like the package's --url.
  // No feature gate (plans.py has no url flag — verified); only the
  // captures-per-search cap applies. A bad URL is an honest error
  // and NO fetch runs. A URL and a keyword can't be searched
  // together (one is an exact-post search, the other is full-text);
  // broad search doesn't combine with a URL either (it is a handle
  // search) — the URL wins and broad is ignored.
  const urlPanel = $("stab-url") && $("stab-url").getAttribute &&
    $("stab-url").getAttribute("aria-selected") === "true";
  const urlEl = $("post-url");
  const postUrlRaw = (urlPanel && urlEl) ? urlEl.value.trim() : "";
  let postUrl = "", urlNet = null;
  if (postUrlRaw) {
    const UM = (typeof window !== "undefined") ? window.WS_URL_MODE : null;
    const parsed = UM ? UM.parsePostUrl(postUrlRaw)
      : { error: "Single-post-URL search isn't available — the page didn't finish loading. Reload and try again." };
    if (parsed.error) { $("status").textContent = parsed.error + " No search was run."; return; }
    if (keyword) { $("status").textContent = "A post URL and a keyword can't be searched together — clear one of them. No search was run."; return; }
    postUrl = parsed.url; urlNet = parsed.net;
    net = urlNet; id = postUrl;
  }
  // Handle validation (injection) + Bluesky bare-handle normalize.
  if (!postUrl && !kwPanel && window.WS_HANDLE) {
    const vnet = net === "__all" ? "x" : net;
    const verr = window.WS_HANDLE.validateHandle(vnet, id);
    if (verr) { $("status").textContent = verr + " No search was run."; return; }
    if (net !== "__all") id = window.WS_HANDLE.archiveId(net, id);
  }
  if (kwPanel && id && window.WS_HANDLE) {
    const verr2 = window.WS_HANDLE.validateHandle("x", id);
    if (verr2) { $("status").textContent = verr2 + " No search was run."; return; }
  }
  if (!await ensureSearchToken()) return; // bot check first (no-op when unconfigured)
  // Stale results tabs/facets from the previous search never
  // carry into this one (results-tabs.js owns that DOM).
  if (window.WS_RESULTS_TABS && window.WS_RESULTS_TABS.clearResults) {
    window.WS_RESULTS_TABS.clearResults();
  }
  if (!kwPanel && ((($("broad") && $("broad").checked) || net === "__all")) && !postUrl) { await searchBroad(id, limit, from, to, clampNote); return; }
  if (net === "__all") net = "x";
  // Which sources run. Arquivo.pt CDX mode only lists X, Bluesky and
  // Mastodon per handle; other networks need a keyword (Pro) or fall
  // back to Wayback-only for Both. Keyword mode is network-agnostic.
  // Ghostarchive (web/ghostarchive.js) lists X and Bluesky only;
  // Common Crawl (web/commoncrawl.js) lists every supported network.
  const GH = (typeof window !== "undefined") ? window.WS_GHOSTARCHIVE : null;
  const CC = (typeof window !== "undefined") ? window.WS_COMMONCRAWL : null;
  let runWayback = !kwPanel && (source === "wayback" || source === "both");
  let runArquivo = source === "arquivo" || source === "both";
  let runGhostarchive = !kwPanel && (source === "ghostarchive" || source === "both");
  let runCommoncrawl = !kwPanel && (source === "commoncrawl" || source === "both");
  // WARP: exact post URL only (Japanese public-institution scope);
  // no per-handle listing, so handle/keyword/broad never run it.
  const runWarp = !!postUrl && !kwPanel && source === "both";
  const warpNote = runWarp
    ? "One part of the index covers Japanese public institutions only, for this exact URL — captures may be missing for other sites."
    : "";
  const arquivoPatterns = AQ ? AQ.patternsFor(net) : null;
  let arquivoNote = "";
  // URL mode skips the per-handle-listing gate: Arquivo.pt CDX
  // answers any exact URL, so the X/Bluesky/Mastodon-only listing
  // limit does not apply (same as the package's --url).
  if (runArquivo && !keyword && !arquivoPatterns && !postUrl) {
    if (source === "arquivo") {
      $("status").textContent = "Full-text index isn't available — the page didn't finish loading. Reload and try again.";
      return;
    }
    runArquivo = false;
    arquivoNote = "Part of the index isn't available — some captures may be missing.";
  }
  // Ghostarchive: X and Bluesky only (same gate shape as Arquivo.pt).
  // URL mode skips the gate: Ghostarchive search answers any exact URL.
  const ghostarchivePatterns = GH ? GH.patternsFor(net) : null;
  let ghostarchiveNote = "";
  if (runGhostarchive && !ghostarchivePatterns && !postUrl) {
    if (source === "ghostarchive") {
      $("status").textContent = "That part of the index can't list " + NETWORKS[net].name + " posts by handle — it covers X and Bluesky only.";
      return;
    }
    runGhostarchive = false;
    ghostarchiveNote = "Part of the index has no per-handle listing for " + NETWORKS[net].name + " — some captures may be missing.";
  }
  // Common Crawl: every supported network has a prefix, so the gate
  // only fires when the module failed to load. URL mode skips it:
  // the index answers any exact URL (or an honest empty).
  const commoncrawlPatterns = CC ? CC.patternsFor(net) : null;
  let commoncrawlNote = "";
  if (runCommoncrawl && !commoncrawlPatterns && !postUrl) {
    if (source === "commoncrawl") {
      $("status").textContent = "Part of the index isn't available — the page didn't finish loading. Reload and try again.";
      return;
    }
    runCommoncrawl = false;
    commoncrawlNote = "Part of the index isn't available — some captures may be missing.";
  }
  if (window.WS_API_AUTH) window.WS_API_AUTH.clearGate();
  $("go").disabled=true;  $("status").textContent=""; $("notice").textContent="";
  const fa = $("fail-actions"); if (fa) fa.hidden = true;
  const seen=new Set(); let rows=[]; let rowSources=[];
  const counts = {wayback: 0, arquivo: 0, ghostarchive: 0, commoncrawl: 0, memgator: 0, live: 0, warp: 0};
  // Dedup is by (timestamp, canonical URL) across BOTH archives:
  // the same capture in both archives renders once (Wayback steps
  // run first, so Wayback wins the tie) but counts per source still
  // show what each archive returned. The URL is canonicalised by
  // web/url-alias.js (twitter.com <-> x.com, www. stripped) so one
  // capture stored under two hostnames is still one row; different
  // timestamps stay separate captures. If that script failed to
  // load, the exact (timestamp, URL) key is the fallback.
  function addRow(r, src){
    // Date range applies to every dated row incl. live posts
    // (#116); undated rows stay undated, never faked into range.
    // Rows filter on the typed range; the free clamp itself is
    // enforced server-side on every proxy (incl. live-posts) and
    // surfaced via clampNote, never silent.
    const d8 = String(r[1] || "").slice(0, 8);
    const lo = typedFrom;
    if (/^\d{8}$/.test(d8) && ((lo && d8 < lo) || (to && d8 > to))) return false;
    if (!postUrl && !keyword && window.WS_HANDLE &&
        !window.WS_HANDLE.rowMatchesHandle(net, id, r[2])) return false;
    const alias = window.WS_URL_ALIAS;
    const k = alias ? alias.dedupKey(r[1], r[2]) : r[1]+"|"+r[2];
    if (seen.has(k)) return false;
    seen.add(k); rows.push(r); rowSources.push(src); counts[src] += 1;
    return true;
  }
  // A failed search shows NOTHING as a result — no demo rows, no
  // command to run elsewhere. modes.js renders the retry / sample /
  // direct-CDX options; without it, a plain honest message.
  const fail = (q) => {
    // A tier gate / rate limit / suspension is not an archive
    // failure — show the server's prompt, not the retry UI.
    const gateMsg = window.WS_API_AUTH ? window.WS_API_AUTH.gateMessage() : "";
    if (gateMsg) { $("status").textContent = gateMsg; return; }
    if (window.WS_MODES) window.WS_MODES.showFailure(q);
    else $("status").textContent = "Live search didn't complete — the archive didn't answer in time. No results are shown, because none were returned.";
  };
  // finishSearch + gate note: partial results stay, and the gate
  // prompt (e.g. keyword needs Pro) is appended, never swallowed
  // into a plain "0 captures".
  const finish = (r, rs, lim, meta) => {
    finishSearch(r, rs, lim, meta);
    const gateMsg = window.WS_API_AUTH ? window.WS_API_AUTH.gateMessage() : "";
    if (gateMsg) $("status").textContent += " " + gateMsg;
  };
  const failQ = {net, id, limit, from, to, source, url: postUrl || null};
  try{
    const SJ = window.WS_SEARCH_JOB;
    if (!SJ) {
      // search-job.js missing: legacy loop, but a pattern that fails
      // is still counted — all patterns failing is a failed search,
      // not an empty result.
      let failed = 0, failedArquivo = 0, failedWayback = 0, failedGhostarchive = 0, failedCommoncrawl = 0, failedWarp = 0, total = 0;
      if (runWayback) {
        // URL mode: one step, the exact URL — no {id} in it, so
        // fetchSingle's replace is a no-op (same as the package).
        for (const pat of (postUrl ? [postUrl] : NETWORKS[net].patterns)) {
          total += 1;
          try {
            for (const r of await fetchSingle(pat, id, limit, from, to)) addRow(r, "wayback");
          } catch (e) { failed += 1; failedWayback += 1; }
          if (rows.length >= limit) break;
        }
      }
      if (runArquivo && AQ) {
        const asteps = AQ.arquivoSteps({net, id, keyword, keywordOpts, limit, from, to, addRow, urlPattern: postUrl || null});
        for (const st of asteps) {
          total += 1;
          try { await st.run(); } catch (e) { failed += 1; failedArquivo += 1; }
        }
      }
      if (runGhostarchive && GH) {
        const gsteps = GH.ghostarchiveSteps({net, id, limit, from, to, addRow, urlPattern: postUrl || null});
        for (const st of gsteps) {
          total += 1;
          try { await st.run(); } catch (e) { failed += 1; failedGhostarchive += 1; }
        }
      }
      if (runCommoncrawl && CC) {
        const csteps = CC.commoncrawlSteps({net, id, limit, from, to, addRow, urlPattern: postUrl || null});
        for (const st of csteps) {
          total += 1;
          try { await st.run(); } catch (e) { failed += 1; failedCommoncrawl += 1; }
        }
      }
      if (window.WS_EXTRA_SOURCES) {
        for (const st of window.WS_EXTRA_SOURCES.steps({net, id, limit, from, to, addRow, urlPattern: postUrl || null})) {
          total += 1;
          try { await st.run(); } catch (e) { failed += 1; }
        }
      }
      if (runWarp) {
        for (const st of warpSteps({net, id, limit, from, to, addRow, urlPattern: postUrl})) {
          total += 1;
          try { await st.run(); } catch (e) { failed += 1; failedWarp += 1; }
        }
      }
      if (total && failed === total) { fail(failQ); return; }
      finish(rows, rowSources, limit, {net, id, failed, failedArquivo, failedWayback,
        failedGhostarchive, failedCommoncrawl, failedWarp,
        counts: (runArquivo || runGhostarchive || runCommoncrawl || runWarp) ? counts : null,
        arquivoNote, ghostarchiveNote, commoncrawlNote, warpNote, clampNote, stopped: false, url: postUrl || null, keyword: keyword || null, keywordScope});
      return;
    }
    // One SearchJob step per CDX pattern (Wayback) plus the Arquivo.pt
    // steps (CDX patterns or one keyword step) plus the Ghostarchive
    // and Common Crawl steps: the progress bar shows which pattern
    // is being searched and how many captures are in so far, and
    // Pause / Stop / Resume work on the live search. In "All
    // archives" mode the Wayback steps do NOT end the job early at
    // the limit — the other archives still get their turn;
    // finishSearch caps the rendered rows at the limit. Common
    // Crawl runs last (it is the slowest source).
    const ref = {};
    const steps = [];
    if (runWayback) {
      // URL mode: one step for the exact URL instead of one step per
      // handle pattern — the pattern IS the post URL (no {id}).
      const waybackPats = postUrl ? [postUrl] : NETWORKS[net].patterns;
      waybackPats.forEach((pat, i) => {
        steps.push({
          label: postUrl ? NETWORKS[net].name + " — this post"
            : NETWORKS[net].name + " — pattern " + (i+1) + "/" + NETWORKS[net].patterns.length,
          run: async (signal) => {
            const out = [];
            for (const r of await fetchSingle(pat, id, limit, from, to, signal)) {
              if (addRow(r, "wayback")) out.push(r);
            }
            if (!runArquivo && !runGhostarchive && !runCommoncrawl && !runWarp && rows.length >= limit && ref.job) ref.job.complete(); // enough rows, no other source to run: end as done
            return out;
          },
        });
      });
    }
    if (runArquivo && AQ) {
      steps.push(...AQ.arquivoSteps({net, id, keyword, keywordOpts, limit, from, to, addRow, urlPattern: postUrl || null}));
    }
    if (runGhostarchive && GH) {
      steps.push(...GH.ghostarchiveSteps({net, id, limit, from, to, addRow, urlPattern: postUrl || null}));
    }
    if (runCommoncrawl && CC) {
      steps.push(...CC.commoncrawlSteps({net, id, limit, from, to, addRow, urlPattern: postUrl || null}));
    }
    if (window.WS_EXTRA_SOURCES) {
      steps.push(...window.WS_EXTRA_SOURCES.steps({net, id, limit, from, to, addRow, urlPattern: postUrl || null}));
    }
    if (runWarp) {
      steps.push(...warpSteps({net, id, limit, from, to, addRow, urlPattern: postUrl}));
    }
    const job = new SJ.SearchJob(steps, { concurrency: 3, // sources in parallel, not serial dead-end
      // Single status line: #job-text (painted by bindSearchControls,
      // then overwritten here with the capture count). #status stays
      // empty during the run — it is for the final result only.
      onProgress: (p) => {
        const jt = $("job-text");
        if (jt) jt.textContent = "Searching " + (p.current || NETWORKS[net].name) + "… " + rows.length + " capture(s) so far · " + p.done + "/" + p.total + " checks done";
      },
      onState: (s) => { if (s === "done" || s === "failed" || s === "stopped") $("go").disabled = false; },
    });
    ref.job = job;
    SJ.bindSearchControls(job, {
      bar: $("job-progress"), barFill: $("job-fill"), barText: $("job-text"),
      pauseBtn: $("job-pause"), stopBtn: $("job-stop"), resumeBtn: $("job-resume"),
    });
    if (activeJob && activeJob !== job) activeJob.abandon();
    activeJob = job;
    job.start();
    // Await the job — resolves on done / stopped / failed. After a
    // stop the user may hit Resume: wait for that and re-render when
    // the resumed run settles, instead of leaving the resumed rows
    // unrendered. A newer search abandons this one.
    for (;;) {
      await job.settled();
      const failedSteps = job.results.filter((r) => !r.ok && !r.aborted);
      const failed = failedSteps.length;
      const failedArquivo = failedSteps.filter((r) => (r.label || "").indexOf("Full-text index") === 0).length;
      const failedGhostarchive = failedSteps.filter((r) => (r.label || "").indexOf("Social index") === 0).length;
      const failedCommoncrawl = failedSteps.filter((r) => (r.label || "").indexOf("Broad index") === 0).length;
      const failedWarp = failedSteps.filter((r) => (r.label || "").indexOf("Public-institution index") === 0).length;
      const failedWayback = failed - failedArquivo - failedGhostarchive - failedCommoncrawl - failedWarp;
      if (job.state === "failed") { fail(failQ); return; }
      finish(rows, rowSources, limit, {net, id, failed, failedArquivo, failedWayback,
        failedGhostarchive, failedCommoncrawl, failedWarp,
        counts: (runArquivo || runGhostarchive || runCommoncrawl || runWarp) ? counts : null,
        arquivoNote, ghostarchiveNote, commoncrawlNote, warpNote, clampNote, stopped: job.state === "stopped", url: postUrl || null, keyword: keyword || null, keywordScope});
      if (job.state !== "stopped") return;
      if (!(await job.waitForResume())) return; // a newer search started
    }
  }catch(e){
    fail(failQ);
  }finally{ $("go").disabled=false; }
}
// Default visible range: last 2 years (free range).
(function(){ const f=$("from"),t=$("to"); if(f&&!f.value){const d=new Date();d.setFullYear(d.getFullYear()-2);f.value=d.toISOString().slice(0,10).replace(/-/g,"");} if(t&&!t.value)t.value=new Date().toISOString().slice(0,10).replace(/-/g,""); })();
const goEl = $("go"); if (goEl) goEl.onclick=()=>search();
function download(name, text, type){
  const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([text],{type})); a.download=name; a.click();
}
const csvEl = $("csv"); if (csvEl) csvEl.onclick=()=>{
  // Source is the last column (additive — the archived_post_url
  // column keeps its position). An Arquivo.pt row's snapshot link
  // points to arquivo.pt, never web.archive.org.
  const head="network,identifier,archived_timestamp,original_post_url,archived_post_url,archived_statuscode,archived_mimetype,source\n";
  const body=lastRows.map((r,i)=>[rowNet(i),lastId || $("handle").value,r[1],r[2],archiveLink(rowSource(i),r[1],r[2],r[7]),r[4],r[3],"ArchiveCheck index"].map(v=>{const s=String(v==null?"":v);return `"${(/^[=+\-@\t\r]/.test(s)?"'"+s:s).replace(/"/g,'""')}"`;}).join(",")).join("\n");
  download("archivecheck-captures.csv", head+body, "text/csv");
};
const jsonEl = $("json"); if (jsonEl) jsonEl.onclick=()=>{
  if (!currentCaps().exports.includes("json")) {
    showDlg("JSON export needs Starter",
      "The Free tier exports CSV only. Starter ($9 launch) unlocks JSON — see Pricing in the menu.");
    return;
  }
  download("archivecheck-captures.json", JSON.stringify(lastRows.map((r,i)=>({network:rowNet(i),identifier:lastId || $("handle").value,archived_timestamp:r[1],original_post_url:r[2],archived_post_url:archiveLink(rowSource(i),r[1],r[2],r[7]),archived_statuscode:r[4],archived_mimetype:r[3],source:"ArchiveCheck index"})),null,2), "application/json");
};
// Date pickers live in datepickers.js now (extracted so this file
// stays under the ~500-line ceiling). It initialises itself at load,
// right after this file. The plain YYYYMMDD inputs still work if it
// fails to load.
// Load-time wiring is guarded: console.js also loads on
// research.html, which has no search form or licence card — the
// tools there use the same globals, and a missing element must
// never throw at load.
const lvEl = $("licence-verify"); if (lvEl) lvEl.onclick=()=>verifyLicence();
const lcEl = $("licence-clear"); if (lcEl) lcEl.onclick=()=>clearLicence();
(function(){ try {
  const saved = localStorage.getItem("ws_licence");
  if (saved) { const lk = $("licence-key"); if (lk) lk.value = saved; }
} catch(e) {} applyTier();
  // Dashboard re-run links: ?network=x&handle=jack pre-fills the form.
  // A history entry from a single-post-URL search stores the URL as
  // its handle — a ?handle= that looks like a URL goes into the
  // post-URL field instead, so the re-run is the same URL search.
  const q = new URLSearchParams(location.search);
  const qn = q.get("network"), qh = q.get("handle");
  if (qn && NETWORKS[qn] && sel) sel.value = qn;
  if (qh) {
    if (/^https?:\/\//.test(qh)) { const pu = $("post-url"); if (pu) pu.value = qh; }
    else { const h = $("handle"); if (h) h.value = qh.replace(/^@/, ""); }
  }
})();
