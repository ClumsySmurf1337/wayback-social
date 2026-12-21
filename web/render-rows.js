/* Search results rendering — extracted from console.js so that
 * file stays under the ~500-line ceiling (Track L, 2026-11-27).
 * Loaded right after console.js in index.html; it uses that
 * file's globals (setLastRows, rowSource, archiveLink, $,
 * NETWORKS, lastId, recordHistory, recordUsage) and the SearchJob
 * machinery only through finishSearch's caller. No build step.
 *
 * One job: turn rows + their sources into the results table, the
 * stats, and the honest status line (found / none / stopped-early
 * / some requests failed). The source label and the snapshot link
 * for a row always come from the row's own source — a row is
 * never presented as coming from another archive.
 */
// Per-row source label — named rowSourceLabel, NOT sourceLabel:
// evidence-pack.js already defines a global sourceLabel(records)
// (the pack-level label for a LIST of records), and it loads after
// this file, so a second global sourceLabel here would be
// overwritten by it and this call would throw
// "(records || []).forEach is not a function" on a string.
// (Track K fix, 2026-11-27 — the collision broke every search
// render; see TEST-REPORT.md Track K §2.)
function rowSourceLabel(src){
  return "ArchiveCheck";
}
function statusLabel(r){
  // Removed/suspended posts stay searchable in the archive; when
  // a live check proved it gone, highlight it (Xarchive-style
  // "No longer on X", per network). Unknown is never deleted.
  if (r.live_verdict === "deleted") return '<span class="badge rounded-pill text-bg-danger">No longer live — preserved copy</span>';
  if (String(r[4] || "") === "404") return '<span class="badge rounded-pill text-bg-warning">Gone at capture time</span>';
  if (r.live_verdict === "live") return "Live";
  if (r.live_verdict === "unknown") return "Live check unknown — not counted as deleted";
  const code = String(r[4] || "");
  if (/^2/.test(code)) return "Archived · not checked live";
  if (/^3/.test(code)) return "Archived redirect · not checked live";
  if (/^[45]/.test(code)) return "Archived error response · not checked live";
  return "Not checked live";
}
function escRow(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
function safeHref(u){return /^https?:\/\//i.test(String(u||""))?escRow(u):"#";}
function snapLabelFor(src, ts, extra){
  return "Archived snapshot";
}
function renderRows(rows, sources){
  setLastRows(rows, null, sources);
  const br = $("broad-results"); if (br) br.innerHTML = "";
  const tb = document.querySelector("#results tbody"); tb.innerHTML="";
  // Snapshot depth: duplicates grouped by unique post URL.
  const depth = {};
  rows.forEach((r) => { const k = String(r[2] || "").replace(/^https?:\/\/(www\.|m\.|mobile\.)?/, "").replace(/\/$/, ""); depth[k] = (depth[k] || 0) + 1; });
  rows.forEach((r, i)=>{
    const tr=document.createElement("tr");
    const ts=r[1], orig=r[2], src = rowSource(i);
    // Layout v2 results tabs filter on these. Status is the live
    // verdict only when one was actually checked (r.live_verdict);
    // otherwise "unknown" — never guessed from the archive status.
    if (tr.dataset) {
      tr.dataset.status = r.live_verdict || "unknown";
      tr.dataset.network = (typeof rowNet === "function" && rowNet(i)) || "";
      // Facet chips filter on this; undated rows get "" (no year
      // chip, and a year filter hides them) — never a faked year.
      tr.dataset.year = ts && /^\d{4}/.test(ts) ? ts.slice(0, 4) : "";
    }
    const snap = archiveLink(src, ts, orig, r[7]);
    const snapLabel = snapLabelFor(src, ts, r[7]);
    // A row with no parsable date (Ghostarchive) shows "no date"
    // instead of a broken "--  :" — the timestamp is empty, never
    // faked (see web/ghostarchive.js).
    const dateCell = /^\d{12}/.test(String(ts || ""))
      ? `${ts.slice(0,4)}-${ts.slice(4,6)}-${ts.slice(6,8)} ${ts.slice(8,10)}:${ts.slice(10,12)}`
      : "no date";
    tr.innerHTML=`<td>${escRow(dateCell)}</td>
    <td><a href="${safeHref(orig)}" target="_blank" rel="noopener">${escRow(orig)}</a>${r[9] ? `<div><strong>${escRow(r[9])}</strong></div>` : ""}${r[8] ? `<div class="muted">${escRow(r[8])}</div>` : ""}${depth[String(orig || "").replace(/^https?:\/\/(www\.|m\.|mobile\.)?/, "").replace(/\/$/, "")] > 1 ? ` <span class="badge rounded-pill text-bg-secondary">${depth[String(orig || "").replace(/^https?:\/\/(www\.|m\.|mobile\.)?/, "").replace(/\/$/, "")]} snapshots</span>` : ""}</td>
    <td><a href="${safeHref(snap)}" target="_blank" rel="noopener">${escRow(snapLabel)}</a></td>
    <td>${statusLabel(r)}</td>
    <td>${rowSourceLabel(src)}</td>`;
    tb.appendChild(tr);
  });
  $("results").hidden = !rows.length;
  $("actions").hidden = !rows.length;
  // Undated rows (Ghostarchive) are excluded from the range: the
  // earliest/latest years come from dated captures only.
  const dates = rows.map(r=>r[1]).filter(Boolean).sort();
  const counts = {wayback: 0, arquivo: 0, ghostarchive: 0, commoncrawl: 0, warp: 0};
  lastRowsSource.forEach(s => { if (counts[s] !== undefined) counts[s] += 1; });
  const multi = counts.arquivo + counts.ghostarchive + counts.commoncrawl + counts.warp > 0;
  $("stats").innerHTML = rows.length
    ? `<div><b>${rows.length}</b>captures</div><div><b>${Object.keys(depth).length}</b>unique posts</div>`
      + (dates.length
        ? `<div><b>${dates[0].slice(0,4)}</b>earliest</div><div><b>${dates[dates.length-1].slice(0,4)}</b>latest</div>`
        : `<div><b>—</b>no dated captures</div>`)
      + ""
    : "";
}
// Shared tail of a single-network search: sort, label the outcome
// honestly (found / none / stopped-early / some requests failed),
// render, and record history only for real results. meta.counts is
// the per-source row count ({wayback, arquivo, ghostarchive,
// commoncrawl}) for the sources that ran; meta.failedArquivo /
// meta.failedWayback / meta.failedGhostarchive /
// meta.failedCommoncrawl name the sources that didn't answer, so a
// one-source failure never looks like a total failure;
// meta.arquivoNote / meta.ghostarchiveNote / meta.commoncrawlNote
// carry the honest "no per-handle listing for this network" lines
// for All-archives searches on unsupported networks.
function finishSearch(rows, rowSources, limit, meta){
  lastId = meta.keyword || meta.id;
  const order = rows.map((r, i) => i).sort((a, b) => String(rows[b][1]||"").localeCompare(String(rows[a][1]||""))); // newest first: truncation must never hide newest
  rows = order.map(i => rows[i]);
  rowSources = order.map(i => rowSources[i]);
  if (!rows.length) {
    $("status").textContent = meta.stopped
      ? "Search stopped before any captures were found — no results yet. Resume to continue with the remaining patterns."
      : (meta.failed || meta.failedArquivo || meta.failedWayback ||
         meta.failedGhostarchive || meta.failedCommoncrawl || meta.failedWarp)
        ? "Couldn't confirm any captures — part of the index didn't answer, so this is not a confirmed empty result. Retry in a minute."
      : (meta.keyword
        ? "No captures found for that keyword. Try different words, or widen the range (🔒 all-time: Starter+)."
        : meta.url
        ? "No captures found for that post URL. The post may never have been archived, or the URL may be wrong — check it opens in a browser first."
        : "No captures found for that handle on this network. Check the spelling, try All networks, or widen the range (🔒 all-time: Starter+) — some networks are barely archived.")
      + (meta.failed ? " (" + meta.failed + " request(s) to the archive didn't answer — the archive may be slow; retry.)" : "")
      + (meta.arquivoNote ? " " + meta.arquivoNote : "")
      + (meta.ghostarchiveNote ? " " + meta.ghostarchiveNote : "")
      + (meta.keyword ? " Scope: " + (meta.keywordScope || "all languages/sites") + " · full-text results are at least a year old — empty here is not proof nothing exists." : "")
      + (meta.commoncrawlNote ? " " + meta.commoncrawlNote : "")
      + (meta.warpNote ? " " + meta.warpNote : "");
  } else {
    const uniq = new Set(rows.map(r=>String(r[2]||"").toLowerCase())).size; const shownNote = ` (${uniq} unique post${uniq===1?"":"s"})` + (rows.length > limit ? ` Showing the newest ${limit} captures.` : "");
    // Keyword search has no network (and the handle is only an
    // optional URL filter): never claim the selected network.
    const bits = [meta.keyword
      ? `Found ${rows.length} capture(s) matching that keyword${meta.id ? " for @" + meta.id : ""}.${shownNote} Keyword search checks the full-text part of the index — any site, not only the 14 networks${meta.id ? ", and the handle filter matches the post URL, not authorship" : ""}.`
      : meta.url
      ? `Found ${rows.length} capture(s) of this post on ${NETWORKS[meta.net].name}.${shownNote}`
      : `Found ${rows.length} capture(s) for @${meta.id} on ${NETWORKS[meta.net].name}.${shownNote}`];
    if (meta.stopped) bits.push("Search stopped early — partial results.");
    if (meta.failed) bits.push(meta.failed + " check(s) still didn't answer after an automatic retry — shown captures are real, but more may exist. Search again for the full picture.");
    // "Showing X only" is only true when the failed source
    // contributed no rows; a partial failure (one pattern of
    // several) must not claim the other source is all there is.
    const counts = meta.counts || {};
    if (meta.failedArquivo) bits.push(counts.arquivo
      ? "Part of the index didn't answer — some captures may be missing."
      : "Part of the index didn't answer — results may be incomplete.");
    if (meta.failedWayback) bits.push(counts.wayback
      ? "Part of the index didn't answer — some captures may be missing."
      : "Part of the index didn't answer — results may be incomplete.");
    if (meta.failedGhostarchive) bits.push("Part of the index didn't answer — some captures may be missing.");
    if (meta.failedCommoncrawl) bits.push("Part of the index didn't answer — some captures may be missing.");
    if (meta.failedWarp) bits.push("Part of the index didn't answer — some captures may be missing.");
    if (meta.keyword) bits.push("Scope: " + (meta.keywordScope || "all languages/sites") + " · full-text results are at least a year old, coverage skews Portuguese-weighted.");
    if (meta.arquivoNote) bits.push(meta.arquivoNote);
    if (meta.ghostarchiveNote) bits.push(meta.ghostarchiveNote);
    if (meta.commoncrawlNote) bits.push(meta.commoncrawlNote);
    if (meta.warpNote) bits.push(meta.warpNote);
    $("status").textContent = [...new Set(bits)].join(" ");
  }
  if (meta.clampNote) $("status").textContent += " " + meta.clampNote;
  const shownRows = rows.slice(0, limit);
  const shownSources = rowSources.slice(0, limit);
  renderRows(shownRows, shownSources);
  if (rows.length) { recordHistory(meta.keyword ? "keyword" : meta.net, meta.keyword || meta.id, rows.length); recordUsage(); }
  // Cross-page rows (web/state.js): persist only the SHOWN rows.
  // Each source returns up to `limit` rows and the merge can hold
  // several times the tier cap; saving the full list handed the
  // research tools (and sessionStorage) captures past the cap
  // that the results table correctly locked behind the teaser.
  // The setLastRows call inside renderRows already saved the rows
  // without meta; this overwrites it with what the search was.
  if (typeof window !== "undefined" && window.WS_STATE) {
    try { window.WS_STATE.saveRows(shownRows, shownRows.map(function () { return null; }), shownSources, { id: meta.keyword || meta.id, net: meta.keyword ? null : meta.net, url: meta.url || null, mode: meta.keyword ? "keyword" : meta.url ? "url" : "search" }); } catch (e) {}
  }
}
