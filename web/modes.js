/* wayback-social web console — modes: all-network search and the
 * search-failure UI. Loaded after console.js (and presets-ui.js,
 * which owns the presets + honest-limits box); it uses console.js
 * globals ($, NETWORKS, cdxUrl, currentCaps, currentTier,
 * renderRows, setLastRows, recordHistory, recordUsage, search) and
 * the presets-ui.js globals (PRESETS, LIMITS_LINE, activatePreset).
 * No build step. No external-tool text anywhere in this file or on the page:
 * a failed search shows nothing as a result — only retry and a
 * clearly-labelled verified sample.
 */

// --- Verified sample (labelled, never presented as a live result) ----
const SAMPLE_ROW = ["com,twitter)/jack/status/20","20060321212430",
  "https://twitter.com/jack/status/20","text/html","200","ABC","1"];
function fmtRangeDate(s){
  return (s && s.length === 8) ? s.slice(0,4) + "-" + s.slice(4,6) + "-" + s.slice(6,8) : s;
}
function rangePhrase(from, to){
  if (from && to) return "your " + fmtRangeDate(from) + " – " + fmtRangeDate(to) + " range";
  if (from) return "your range starting " + fmtRangeDate(from);
  if (to) return "your range ending " + fmtRangeDate(to);
  return "";
}
// The sample is ONE fixed capture (2006-03-21). It must respect the
// From/To range like a real result: if 2006 falls outside the user's
// range, say so instead of showing the row — showing it would repeat
// the "date stuck at 2006" bug (a 2006 row under a 2020–2023 query).
function loadSample(){
  const fa = $("fail-actions"); if (fa) fa.hidden = true;
  const from = $("from") ? $("from").value.trim() : "";
  const to = $("to") ? $("to").value.trim() : "";
  const inR = (window.WS_SEARCH_JOB && window.WS_SEARCH_JOB.inRange)
    || function (ts, f, t) {
      if (!ts || ts.length < 8) return true;
      const d = ts.slice(0, 8);
      return !(f && d < f) && !(t && d > t);
    };
  if (!inR(SAMPLE_ROW[1], from, to)) {
    $("status").textContent = "The verified sample is from 2006-03-21, outside " + rangePhrase(from, to) + " — so it isn't shown as a result. Clear the dates or widen the range to see it.";
    $("notice").textContent = "No rows are shown, because the only sample we have predates your range.";
    return;
  }
  $("status").textContent = "Verified sample — NOT a live result: 1 capture, 2006-03-21, twitter.com/jack/status/20 (jack's first post). Run a search above for live results.";
  $("notice").textContent = "";
  renderRows([SAMPLE_ROW]);
}

// --- Search failure: retry + labelled sample only ------------------
let lastDemo = false;
function showFailure(q){
  $("status").textContent = "Live search didn't complete — the archive didn't answer in time. No results are shown, because none were returned.";
  $("notice").textContent = "The index is slow or unreachable right now, even after retries. Tap Retry search — partial results from other sources are shown whenever any source answers.";
  const fa = $("fail-actions");
  if (fa) fa.hidden = false;
  lastDemo = !!q.demo;
}

// --- All-network search: one handle, every network, grouped ---------
const SAMPLES_PER_NETWORK = 3;
// A stalled archive.org fetch used to hang broad search indefinitely:
// fetchPattern() has no timeout, the CDX proxy has none, and the dev
// server has none — the E2E agent waited 240s on a stalled broad
// search and got nothing. Normal CDX fetches take 30–90s, so 120s is
// above the healthy range with headroom and bounds every stall.
// A timed-out pattern counts as a failed pattern (the network is
// recorded, the job continues with the next network) — it must NOT
// look like a user Stop, so the timeout error is a distinct
// TimeoutError, not an AbortError (see fetchPatternTimed).
const FETCH_TIMEOUT_MS = 120_000;
// One CDX pattern fetch with a timeout. The job's own signal (Stop)
// still aborts: a real Stop rejects with AbortError, a timeout
// rejects with TimeoutError — the caller must tell them apart, or a
// slow archive would stop the whole job as if the user hit Stop.
// timeoutMs is injectable for tests (production default 120s).
async function fetchPatternTimed(pat, id, limit, from, to, signal, timeoutMs, broad) {
  const ms = typeof timeoutMs === "number" ? timeoutMs : FETCH_TIMEOUT_MS;
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, ms);
  const onAbort = () => ctrl.abort();
  if (signal) {
    if (signal.aborted) ctrl.abort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  try {
    return await fetchPattern(pat, id, limit, from, to, ctrl.signal, broad);
  } catch (e) {
    if (timedOut && e && e.name === "AbortError") {
      const err = new Error("archive fetch timed out after " + Math.round(ms / 1000) + "s");
      err.name = "TimeoutError";
      throw err;
    }
    throw e;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onAbort);
  }
}
// One network's check: all its CDX patterns, first 3 rows kept as
// samples. A pattern that fails is counted, not silently skipped —
// a network is "failed" only when it produced no rows AND at least
// one of its patterns failed (a slow archive, not an empty archive).
// A timed-out pattern is a failed pattern (TimeoutError, not
// AbortError), so the check continues with the next pattern instead
// of stopping the whole job.
// Tuned 2026-12-12 after prod evidence: sequential found 10/14
// (~30s/network); 5-way parallel with a 45s deadline finished in
// 105s but 12/14 didn't answer. Five simultaneous CDX prefix scans
// through one proxy contend server-side — each scan's latency
// multiplies instead of dividing, so most blew the 45s cap, and
// the primary check ate the whole deadline leaving the coverage
// fallback ~0ms. So: fewer in flight (3), a deadline above the
// healthy sequential latency (90s), a reserved fallback share of
// that deadline (below), and a staggered first wave so the three
// workers don't burst the index in the same instant.
const BROAD_NETWORK_TIMEOUT_MS = 90_000;
// Networks checked in parallel. MUST be passed to SearchJob — its
// default concurrency is 1 (sequential), which is exactly the bug
// that kept prod all-network search at ~30s/network despite the
// parallel SearchJob landing (2026-12-12).
const BROAD_CONCURRENCY = 3;
// First-wave start stagger (worker i waits i * this). Later waves
// desync naturally as networks finish at different times.
const BROAD_STAGGER_MS = 500;
// Share of the per-network deadline the primary index may use when
// a fallback source covers the network; the rest is reserved so
// the fallback actually gets time to answer.
const BROAD_PRIMARY_SHARE = 0.6;
function broadJobOpts(onProgress, onState) {
  // retry:false — coverage fallback sources already cover a failed
  // primary check; a job-level retry would double the deadline.
  return { concurrency: BROAD_CONCURRENCY, retry: false, onProgress, onState };
}
async function checkNetwork(net, rawId, limit, from, to, signal, timeoutMs, broadSession){
  const id = (typeof window!=="undefined" && window.WS_HANDLE) ? window.WS_HANDLE.archiveId(net, rawId) : rawId;
  const budget = typeof timeoutMs === "number" ? timeoutMs : FETCH_TIMEOUT_MS;
  const start = Date.now();
  const deadline = start + budget;
  const remaining = () => Math.max(1, deadline - Date.now());
  let count = 0, failedPatterns = 0, answered = false;
  const samples = [], sampleSources = [], seen = new Set(), seenPosts = new Set(); let lockedPosts = 0;
  // Dedup like single search (console.js addRow): the same capture
  // under twitter.com and x.com, or in two sources, is one capture.
  // Without this, parallel patterns double-count.
  const broad = broadSession ? { session: broadSession, network: net } : null;
  const add = (rows, source) => {
    // Server-locked: count only, no rows sent. Cap at limit —
    // per-pattern locked counts otherwise double-count past the
    // cap (YouTube showed 20 at limit 10, 2026-12-14 benchmark).
    if (rows.lockedCount) { count = Math.min(limit, count + rows.lockedCount); lockedPosts += rows.lockedCount; }
    for (const r of rows) {
      // Date range applies to EVERY row incl. live posts (#116):
      // a dated row outside from/to never renders. Undated rows
      // stay undated (never faked into range).
      const d8 = String(r[1] || "").slice(0, 8);
      if (/^\d{8}$/.test(d8) && ((from && d8 < from) || (to && d8 > to))) continue;
      if (typeof window !== "undefined" && window.WS_HANDLE &&
          !window.WS_HANDLE.rowMatchesHandle(net, id, r[2])) continue;
      const alias = (typeof window !== "undefined") && window.WS_URL_ALIAS;
      const k = alias ? alias.dedupKey(r[1], r[2]) : r[1] + "|" + r[2];
      if (seen.has(k)) continue;
      seen.add(k);
      seenPosts.add(String(r[2]||"").toLowerCase().replace(/^https?:\/\/(www\.|m\.|mobile\.)?/,"").replace(/\/$/,""));
      if (count < limit) count += 1;
      samples.push(r); sampleSources.push(source);
    }
  };
  // Fallback sources covering this network, specialist first:
  // narrow per-network indexes on other hosts (not subject to the
  // primary index's contention) before the broad crawl, whose
  // index is the slowest/degraded one. Resolved up front so the
  // primary budget can reserve them their share of the deadline.
  const fallbacks = [];
  if (typeof window !== "undefined") {
    for (const [mod, fn, source] of [
      [window.WS_GHOSTARCHIVE, "fetchGhostarchiveTimed", "ghostarchive"],
      [window.WS_ARQUIVO, "fetchArquivoTimed", "arquivo"],
      [window.WS_COMMONCRAWL, "fetchCommoncrawlTimed", "commoncrawl"],
    ]) {
      if (!mod || !mod.patternsFor || !mod[fn]) continue;
      const pats = mod.patternsFor(net) || [];
      if (pats.length) fallbacks.push([mod, fn, source, pats]);
    }
  }
  const primaryDeadline = fallbacks.length
    ? start + Math.round(budget * BROAD_PRIMARY_SHARE) : deadline;
  const primaryRemaining = () => Math.max(1, primaryDeadline - Date.now());
  // Parity with single search (2026-12-12, broad X @jack 0 vs
  // single X 9): single runs EVERY pattern with its own 120s
  // bound plus a retry, then merges every source. Broad used to
  // run patterns sequentially inside one shared primary slice —
  // twitter.com/{id}/status/* alone ate the slice on a slow
  // index, so x.com/{id}/status/* was never queried at all.
  // Patterns now run in parallel inside the slice: same patterns,
  // same limit/from/to, each gets the full slice.
  let primaryAnswered = false;
  // Early exit (2026-12-14 benchmark): once count reaches the cap,
  // remaining patterns only burn the slice (X had 10 rows at 26s,
  // waited to 54s for a timeout). Abort them; that abort is not a
  // failure and not a user Stop.
  const earlyCtrl = new AbortController();
  let earlyExit = false;
  if (signal) {
    if (signal.aborted) earlyCtrl.abort();
    else signal.addEventListener("abort", () => earlyCtrl.abort(), { once: true });
  }
  const primarySignal = earlyCtrl.signal;
  const primaryResults = await Promise.all(NETWORKS[net].patterns.map(async (pat) => {
    try {
      const rows = await fetchPatternTimed(pat, id, limit, from, to, primarySignal, primaryRemaining(), broad);
      answered = true; primaryAnswered = true; add(rows, "wayback");
      if (count >= limit && !earlyExit) { earlyExit = true; earlyCtrl.abort(); }
      return { rows };
    } catch (e) { return { error: e }; }
  }));
  for (const r of primaryResults) {
    if (r.error) {
      if (r.error.name === "AbortError") {
        if (signal && signal.aborted) throw r.error;
        if (!earlyExit) failedPatterns += 1;
      } else failedPatterns += 1;
    }
  }
  // Coverage fallback + specialist merge: single search merges
  // the specialist sources (social/full-text) even when the
  // primary found rows, so broad does too while under the limit
  // — otherwise a network the primary lists thinly (or not at
  // all, X) shows fewer captures broad than single. The broad
  // crawl stays zero-only: it is the slowest source and largely
  // duplicates the primary. Sources run in parallel inside the
  // reserved share (sequentially, the first specialist ate it
  // and the rest never answered). A source answering empty also
  // clears "failed" when every fallback answered: the network
  // was checked, it simply has no captures in range.
  let fallbackAttempted = false, fallbacksAnswered = 0, fallbacksTried = 0;
  const runFallbacks = async (list) => {
    const jobs = [];
    for (const [mod, fn, source, pats] of list) {
      fallbacksTried += 1;
      jobs.push((async () => {
        let ok = false;
        await Promise.all(pats.map(async (pat) => {
          if (Date.now() >= deadline) { failedPatterns += 1; return; }
          try {
            const rows = await mod[fn]({ mode: "cdx", pattern: pat, handle: id, limit, from, to, broad }, signal, remaining());
            ok = true; answered = true; add(rows, source);
          } catch (e) {
            if (e && e.name === "AbortError") throw e;
            failedPatterns += 1;
          }
        }));
        if (ok) fallbacksAnswered += 1;
      })());
    }
    await Promise.all(jobs);
  };
  if (Date.now() < deadline) {
    // ALL sources against EVERY network (John 2026-12-14, #114):
    // fallbacks + live run UNCONDITIONALLY (not only while
    // count < limit) — a network whose primary filled the cap can
    // still hold captures only another archive has, and skipping
    // them made "all sources" conditional. The per-network
    // deadline still bounds total time/cost; count stays capped.
    if (fallbacks.length) { fallbackAttempted = true; await runFallbacks(fallbacks); }
    // Live posts merge into broad too (Bluesky/Mastodon/Reddit/RSS nets).
    if (["bluesky","mastodon","reddit","tumblr","medium","pinterest","youtube"].includes(net) && window.WS_EXTRA_SOURCES
        && Date.now() < deadline) {
      fallbackAttempted = true; fallbacksTried += 1;
      try {
        for (const st of window.WS_EXTRA_SOURCES.steps({
          net, id, limit, from, to,
          addRow: (r) => { const before = count; add([r], "live"); return count > before || samples.includes(r); },
          urlPattern: null })) await st.run(signal);
        fallbacksAnswered += 1; answered = true;
      } catch (e) {
        if (e && e.name === "AbortError") throw e;
        failedPatterns += 1;
      }
    }
  }
  // 0 is only honest when established: if the primary never
  // answered and some fallback source also didn't, "0 captures"
  // would be a guess — report didn't-answer instead. (Broad X
  // showed 0 while single found 9 exactly this way.)
  const incomplete = fallbackAttempted && fallbacksAnswered < fallbacksTried;
  const order = samples.map((r,i)=>i).sort((a,b)=>String(samples[b][1]||"").localeCompare(String(samples[a][1]||""))).slice(0, SAMPLES_PER_NETWORK);
  return { net, count, postCount: seenPosts.size, samples: order.map(i=>samples[i]), sampleSources: order.map(i=>sampleSources[i]),
    failed: count === 0 && failedPatterns > 0 &&
      (!answered || (incomplete && !primaryAnswered)),
    failedPatterns };
}

// --- All-sources collector for batch + deleted diff (#113) -------
// Batch/diff used to query the primary patterns only while copy
// said "same archive search". This runs the SAME source set as
// single search for one handle: primary patterns + every
// per-handle source module that covers the network + live posts
// where published, merged + alias-deduped, date-filtered.
// Per-source outcome is returned (answered / didn't-answer / rows)
// so callers can say "N of M index parts answered" — upstream
// names never reach the UI. Sources run in parallel; one failing
// source never kills the rest; a user Stop (AbortError) does.
async function collectSourceRows(opts) {
  const { net, id, limit, from, to, signal } = opts;
  const rows = [], sources = [], seen = new Set();
  const perSource = {};
  const add = (r, source) => {
    const d8 = String(r[1] || "").slice(0, 8);
    if (/^\d{8}$/.test(d8) && ((from && d8 < from) || (to && d8 > to))) return false;
    if (typeof window !== "undefined" && window.WS_HANDLE &&
        !window.WS_HANDLE.rowMatchesHandle(net, id, r[2])) return false;
    const alias = (typeof window !== "undefined") && window.WS_URL_ALIAS;
    const k = alias ? alias.dedupKey(r[1], r[2]) : r[1] + "|" + r[2];
    if (seen.has(k)) return false;
    seen.add(k); rows.push(r); sources.push(source);
    perSource[source].rows += 1;
    return true;
  };
  const jobs = [];
  const runSource = (source, fetchers) => {
    perSource[source] = { answered: false, failed: 0, rows: 0 };
    jobs.push((async () => {
      await Promise.all(fetchers.map(async (fn) => {
        try {
          const out = await fn();
          perSource[source].answered = true;
          (out || []).forEach((r) => add(r, source));
        } catch (e) {
          if (e && e.name === "AbortError") throw e;
          perSource[source].failed += 1;
        }
      }));
    })());
  };
  runSource("wayback", NETWORKS[net].patterns.map((pat) => () =>
    fetchPatternTimed(pat, id, limit, from, to, signal)));
  if (typeof window !== "undefined") {
    for (const [mod, fn, source] of [
      [window.WS_ARQUIVO, "fetchArquivoTimed", "arquivo"],
      [window.WS_GHOSTARCHIVE, "fetchGhostarchiveTimed", "ghostarchive"],
      [window.WS_COMMONCRAWL, "fetchCommoncrawlTimed", "commoncrawl"],
    ]) {
      if (!mod || !mod.patternsFor || !mod[fn]) continue;
      const pats = mod.patternsFor(net) || [];
      if (!pats.length) continue;
      runSource(source, pats.map((pat) => () =>
        mod[fn]({ mode: "cdx", pattern: pat, handle: id, limit, from, to }, signal)));
    }
    // Live posts (networks that publish a feed) — same step the
    // single/broad searches merge; date-filtered in add() + server.
    if (window.WS_EXTRA_SOURCES) {
      const liveSteps = window.WS_EXTRA_SOURCES.steps({
        net, id, limit, from, to, urlPattern: null,
        addRow: (r) => add(r, "live"),
      });
      if (liveSteps.length) {
        perSource.live = { answered: false, failed: 0, rows: 0 };
        jobs.push((async () => {
          for (const st of liveSteps) {
            try { await st.run(signal); perSource.live.answered = true; }
            catch (e) {
              if (e && e.name === "AbortError") throw e;
              perSource.live.failed += 1;
            }
          }
        })());
      }
    }
  }
  await Promise.all(jobs);
  // Cap keeps the NEWEST rows (truncation never hides newest).
  const order = rows.map((r, i) => i)
    .sort((a, b) => String(rows[b][1] || "").localeCompare(String(rows[a][1] || "")))
    .slice(0, limit);
  const parts = Object.values(perSource);
  return {
    rows: order.map((i) => rows[i]),
    sources: order.map((i) => sources[i]),
    perSource,
    partsAnswered: parts.filter((x) => x.answered).length,
    partsTotal: parts.length,
    partsFailed: parts.filter((x) => !x.answered).length,
  };
}
// "4 of 5 index parts answered" — honest per-source outcome
// without naming any upstream archive in the UI.
function sourcePartsPhrase(res) {
  if (!res || !res.partsTotal) return "";
  return res.partsFailed
    ? res.partsAnswered + " of " + res.partsTotal +
      " index parts answered — results may be incomplete"
    : "all " + res.partsTotal + " index parts answered";
}

// All 14 networks are CHECKED for every tier (John 2026-12-11);
// find_networks now caps how many networks' RESULTS are shown:
// Free 2, Starter 7, Pro/Studio all. Locked networks contribute
// only an aggregate count teaser — no rows, names or samples leak
// into the DOM, saved rows or exports.
function escBroad(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
function safeBroadHref(u){return /^https?:\/\//i.test(String(u||""))?escBroad(u):"#";}
function splitBroad(perNet, showMax){
  const found = perNet.filter(p => p.count);
  // Server slots are claimed by the networks that ANSWER first
  // (parallel fan-out), not by NETWORKS order. A count-only
  // network (locked server-side: count>0, no samples) must not
  // take a visible slot from a network whose sample rows were
  // actually sent — that rendered an empty heading for the
  // locked network and hid the shown network's rows as "locked".
  // Pick visible by has-samples first (stable, network order
  // within each group), then display in network order.
  const ranked = found.slice().sort((a, b) =>
    ((b.samples && b.samples.length) ? 1 : 0) -
    ((a.samples && a.samples.length) ? 1 : 0));
  const visibleSet = new Set(ranked.slice(0, showMax));
  return { found,
    visible: found.filter(p => visibleSet.has(p)),
    locked: found.filter(p => !visibleSet.has(p)) };
}
async function searchBroad(id, limit, from, to, clampNote){
  if (window.WS_API_AUTH) window.WS_API_AUTH.clearGate();
  // Server-authoritative tier + locked-row session (P1): localStorage
  // tier is display only; caps/slots come from /api/search-session.
  let broadSession = null, caps = currentCaps();
  const onProxy = location.hostname && location.hostname !== "localhost" &&
    location.hostname !== "127.0.0.1";
  if (window.WS_API_AUTH && window.WS_API_AUTH.fetchServerTier) {
    const sess = await window.WS_API_AUTH.fetchServerTier(true);
    if (sess && sess.session_id) {
      broadSession = sess.session_id;
      if (sess.caps) caps = Object.assign({}, caps, sess.caps);
      limit = Math.min(limit, caps.archive_limit);
    } else if (onProxy) {
      $("status").textContent = "Search session couldn't start — try again in a minute.";
      return;
    }
  }
  const nets = Object.keys(NETWORKS);
  const perNet = [];
  if (typeof window !== "undefined" && window.WS_RESULTS_TABS &&
      window.WS_RESULTS_TABS.clearResults) {
    window.WS_RESULTS_TABS.clearResults();
  }
  const br = $("broad-results");
  if (br) br.innerHTML = "";
  $("results").hidden = true; $("actions").hidden = true;
  $("go").disabled = true;
  const fa = $("fail-actions"); if (fa) fa.hidden = true;
  let job = null;
  const SJ = window.WS_SEARCH_JOB;
  function renderBroad(){
    const { found, visible, locked } = splitBroad(perNet, caps.find_networks);
    const lockedCount = locked.reduce((a, p) => a + p.count, 0);
    const failedNets = perNet.filter(p => p.failed);
    const failedPatterns = perNet.reduce((a, p) => a + (p.failedPatterns || 0), 0);
    const stopped = job && job.state === "stopped";
    const bits = [`Handle @${id} found on ${found.length}/${nets.length} networks checked (all 14, every tier).`,
      `Up to ${limit} captures per network; newest ${SAMPLES_PER_NETWORK} per network shown — downloads contain those shown samples only. Run a single-network search for a network's full list.`];
    if (clampNote) bits.push(clampNote);
    if (locked.length) bits.push(`🔒 ${lockedCount} capture${lockedCount === 1 ? "" : "s"} on ${locked.length} more network${locked.length === 1 ? "" : "s"} — ${currentTier()} shows ${caps.find_networks} networks; Starter shows 7, Pro shows all 14.`);
    if (stopped) bits.push("Search stopped early — partial results.");
    if (failedNets.length) bits.push(failedNets.length + " network(s) didn't answer (" + failedNets.map(p => NETWORKS[p.net].name).join(", ") + ") — results may be incomplete.");
    else if (failedPatterns) bits.push(failedPatterns + " check(s) still didn't answer after an automatic retry — shown captures are real, but more may exist.");
    const gateMsg = window.WS_API_AUTH ? window.WS_API_AUTH.gateMessage() : "";
    if (gateMsg) bits.push(gateMsg);
    $("status").textContent = bits.join(" ");
    const lockedSet = new Set(locked.map(p => p.net));
    $("stats").innerHTML = perNet.filter(p => !lockedSet.has(p.net)).map(p =>
      `<div><b>${p.failed ? "—" : p.count}</b>${NETWORKS[p.net].name}${p.failed ? " (didn't answer)" : ""}</div>`).join("") +
      (locked.length ? `<div><b>🔒 ${lockedCount}</b>${locked.length} more networks</div>` : "");
    // Grouped results: per network, up to 3 sample rows with links.
    const flat = [], flatNets = [], flatSources = [];
    if (br) {
      br.innerHTML = visible.map(p => {
        const rowsHtml = p.samples.map(r => {
          const ts = r[1], orig = r[2];
          const src = (p.sampleSources || [])[p.samples.indexOf(r)] || "wayback";
          const snap = (typeof archiveLink === "function") ? archiveLink(src, ts, orig, r[7]) : (location.origin + "/api/snapshot?s=1&ts=" + encodeURIComponent(ts) + "&u=" + encodeURIComponent(orig));
          return `<tr><td>${escBroad(ts.slice(0,4))}-${escBroad(ts.slice(4,6))}-${escBroad(ts.slice(6,8))} ${escBroad(ts.slice(8,10))}:${escBroad(ts.slice(10,12))}</td>` +
            `<td><a href="${safeBroadHref(orig)}" target="_blank" rel="noopener">${escBroad(orig)}</a></td>` +
            `<td><a href="${safeBroadHref(snap)}" target="_blank" rel="noopener">Archived snapshot</a></td>` +
            `<td>${escBroad(r[4] || "")} · ${escBroad(r[3] || "")}</td></tr>`;
        }).join("");
        return `<h3>${NETWORKS[p.net].name} — ${p.count} capture${p.count === 1 ? "" : "s"}${p.postCount ? ` of ${p.postCount} unique post${p.postCount===1?"":"s"}` : ""}${p.count > SAMPLES_PER_NETWORK ? ` (showing newest ${p.samples.length} of ${p.count} — single-network search shows the full list)` : ""}</h3>` +
          `<div class="table-responsive"><table class="table table-hover align-middle"><thead><tr><th scope="col">Archived</th><th scope="col">Post</th><th scope="col">Archived snapshot</th><th scope="col">Status</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>`;
      }).join("") ||
      (locked.length
        ? `<p class="muted">🔒 ${lockedCount} captures found on ${locked.length} more networks — upgrade to see them (Starter shows 7 networks, Pro all 14). <a href="pricing.html">See plans</a></p>`
        : failedNets.length
        ? `<p class="muted">Couldn’t confirm any captures for @${escBroad(id)} — ${failedNets.length} of ${nets.length} networks didn’t answer (${failedNets.map(p => NETWORKS[p.net].name).join(", ")}), so this is not a confirmed empty result. Retry in a minute, or search one network at a time.</p>`
        : stopped
        ? `<p class="muted">Search stopped before any captures were found for @${escBroad(id)} — no results yet, and the networks not yet checked could still have captures. Resume to continue.</p>`
        : `<p class="muted">No captures found for @${escBroad(id)} on any of the ${nets.length} networks checked. Check the spelling, or widen the range (🔒 all-time: Starter+) — some networks are barely archived.</p>`);
    }
    if (br && visible.length && locked.length) {
      br.innerHTML += `<div class="locked-stack"><p>🔒 <b>${lockedCount} more captures</b> on ${locked.length} more networks — Starter shows 7 networks, Pro shows all 14. <a href="pricing.html">See plans</a></p></div>`;
    }
    for (const p of visible) p.samples.forEach((r, i) => {
      flat.push(r); flatNets.push(p.net);
      flatSources.push((p.sampleSources || [])[i] || "wayback");
    });
    setLastRows(flat, flatNets, flatSources);
    // Cross-page rows (web/state.js): broad search has no
    // finishSearch, so persist here — the setLastRows call above
    // already saved the rows without meta; this adds what it was.
    if (typeof window !== "undefined" && window.WS_STATE) {
      try { window.WS_STATE.saveRows(flat, flatNets, flatSources, { id: id, net: null, url: null, mode: "broad" }); } catch (e) {}
    }
    $("actions").hidden = !flat.length;
    // Empty / didn't-answer / stopped-early is not a result to
    // file in device history (single search records only real rows).
    if (found.length) {
      recordHistory("broad", id, found.reduce((a, p) => a + p.count, 0));
      recordUsage();
    }
  }
  try {
    if (!SJ) {
      // search-job.js missing: sequential loop, same failure rules.
      for (const net of nets) {
        try { perNet.push(await checkNetwork(net, id, limit, from, to, undefined, BROAD_NETWORK_TIMEOUT_MS, broadSession)); }
        catch (e) { perNet.push({ net, count: 0, samples: [], failed: true, failedPatterns: 1 }); }
        $("status").textContent = `All-network search: checked ${perNet.length}/${nets.length} networks…`;
      }
    } else {
      // One SearchJob step per network: progress names the network,
      // Pause / Stop / Resume work, and a failed network is a
      // recorded result — not a thrown error that kills the rest.
      job = new SJ.SearchJob(nets.map((net, i) => ({
        label: net,
        run: async (signal) => {
          // Stagger only the first wave (see BROAD_STAGGER_MS);
          // the delay sits outside checkNetwork's deadline.
          if (i > 0 && i < BROAD_CONCURRENCY) {
            await new Promise((resolve, reject) => {
              const t = setTimeout(resolve, i * BROAD_STAGGER_MS);
              if (signal) signal.addEventListener("abort", () => {
                clearTimeout(t);
                const e = new Error("aborted"); e.name = "AbortError"; reject(e);
              }, { once: true });
            });
          }
          return checkNetwork(net, id, limit, from, to, signal, BROAD_NETWORK_TIMEOUT_MS, broadSession);
        },
      })), broadJobOpts(
        (p) => {
          const name = (p.current && NETWORKS[p.current]) ? NETWORKS[p.current].name : "…";
          $("status").textContent = `All-network search: checking ${name} — ${p.done}/${p.total} networks done.`;
        },
        (s) => { if (s === "done" || s === "failed" || s === "stopped") $("go").disabled = false; },
      ));
      SJ.bindSearchControls(job, {
        bar: $("job-progress"), barFill: $("job-fill"), barText: $("job-text"),
        pauseBtn: $("job-pause"), stopBtn: $("job-stop"), resumeBtn: $("job-resume"),
      });
      if (activeJob && activeJob !== job) activeJob.abandon();
      activeJob = job;
      job.start();
      // After a stop the user may hit Resume: wait for that and
      // re-render when the resumed run settles, instead of leaving
      // the resumed networks unrendered. A newer search abandons
      // this one. perNet is rebuilt each pass from job.results.
      for (;;) {
        await job.settled();
        perNet.length = 0;
        for (const r of job.results) {
          perNet.push(r.ok ? r.value : { net: r.label, count: 0, samples: [], failed: true, failedPatterns: 1 });
        }
        // All networks failed = a failed search (retry / direct CDX),
        // not an empty result: "found on 0 networks" would be a lie.
        // A stopped job with nothing found yet is partial, not failed.
        if (perNet.length && perNet.every((p) => p.failed)) {
          const gateMsg = window.WS_API_AUTH ? window.WS_API_AUTH.gateMessage() : "";
          if (gateMsg && job.state !== "stopped") { $("status").textContent = gateMsg; return; }
          if (job.state === "stopped") { renderBroad(); }
          else { showFailure({net: nets[0], id, limit, from, to, demo: false}); return; }
        } else {
          renderBroad();
        }
        if (job.state !== "stopped") break;
        if (!(await job.waitForResume())) return;
      }
    }
  } finally {
    $("go").disabled = false;
  }
}

(function initModes(){
  // initPresets() lives in presets-ui.js now and self-initialises at
  // load (it runs before this file).
  const retry = $("retry");
  if (retry) retry.addEventListener("click", () => {
    const fa = $("fail-actions"); if (fa) fa.hidden = true;
    search(lastDemo);
  });
  const sample = $("sample");
  if (sample) sample.addEventListener("click", loadSample);
  const go = $("go");
  if (go) go.addEventListener("click", () => { lastDemo = false; });
  const demo = $("demo");
  if (demo) demo.addEventListener("click", () => { lastDemo = true; });
})();

// fetchPatternTimed is shared: console.js reuses it for single search
// (fetchSingle) so both search paths have the same 120s stall bound.
window.WS_MODES = { searchBroad, showFailure, loadSample, activatePreset, PRESETS, LIMITS_LINE, fetchPatternTimed, collectSourceRows, sourcePartsPhrase };

if (typeof module !== "undefined" && module.exports) {
  module.exports = { fetchPatternTimed, checkNetwork, FETCH_TIMEOUT_MS, BROAD_NETWORK_TIMEOUT_MS, BROAD_CONCURRENCY, BROAD_STAGGER_MS, BROAD_PRIMARY_SHARE, broadJobOpts, searchBroad, SAMPLES_PER_NETWORK, splitBroad, collectSourceRows, sourcePartsPhrase };
}
