// GET /api/arquivo?mode=cdx&url=...&from=...&to=...&limit=...
//   or /api/arquivo?mode=keyword&q=...&handle=...&limit=...
// Cloudflare Pages Function that proxies Arquivo.pt — the only
// archive with real full-text search, and the second source for the
// web console's archive search (issue #8).
//
// WHY: the web console searched Wayback CDX only. Arquivo.pt covers
// what Wayback missed (its CDX goes back to 1996, and textsearch is
// the only full-text search across any archive). Same-origin
// /api/arquivo keeps the browser path identical to /api/cdx; the
// client falls back to direct arquivo.pt calls on localhost, where
// arquivo.pt sends Access-Control-Allow-Origin: * (verified
// 2026-11-27) so direct calls work.
//
// WHAT IT RETURNS: CDX-array rows, the same shape as /api/cdx — a
// header row, then [urlkey, timestamp, original, mimetype,
// statuscode, digest, length]. The web client parses both identically
// and labels each row with its source (Wayback / Arquivo.pt); the
// snapshot link for an Arquivo.pt row is
// https://arquivo.pt/wayback/<ts>/<url>, never web.archive.org.
//   - mode=cdx: Arquivo.pt wayback/cdx for a URL pattern. from/to
//     (YYYYMMDD) are passed through AND enforced server-side, so a
//     row outside the range can never leak through.
//   - mode=keyword: Arquivo.pt textsearch (full text), then the
//     results are filtered to URLs containing the handle — the
//     handle filter is a URL match, not authorship (same honest rule
//     as the package arquivo --keyword). Keyword search is a Pro
//     feature, enforced server-side (../_lib/tier.js), as is the
//     tier archive_limit clamp and hourly rate limiting
//     (../_lib/rate-limit.js).
//
// SAFETY: allowlisted query params only, no credentials, no POST,
// no request body is forwarded, responses are public and cached
// 5 minutes at the edge. Arquivo.pt is free, no key (250 req/60 s
// per IP on textsearch and CDX — the proxy shares Cloudflare's
// egress IP, so heavy use can hit that limit; a 429 from Arquivo.pt
// is forwarded honestly, never retried into fake rows).
//
// TIMEOUT: the upstream fetch is aborted after 120s (same bound as
// the web client's fetch timeout) — a hung upstream answers 504
// with an honest error, never a hang and never fake rows.
//
// TURNSTILE: verified by the shared verifier in
// ../_lib/turnstile.js (same as /api/cdx — one implementation, no
// hand-sync). When TURNSTILE_SECRET_KEY is not set, the proxy is
// open — that is the state until the human step in
// docs/clerk-auth.md §6.
import { verifyTurnstile } from "../_lib/turnstile.js";
import { resolveSearchTier, clampLimit, clampFromDate, tierGate, corsHeaders, searchCacheControl, appendSearchVary } from "../_lib/tier.js";
import { checkRateLimit } from "../_lib/rate-limit.js";
import { broadGate, broadHeaders } from "../_lib/broad-gate.js";
import { parseKeywordQuery } from "../_lib/keyword-query.js";
import { isSourceEnabled, sourceById } from "../_lib/source-registry.js";

const ARQUIVO_CDX = "https://arquivo.pt/wayback/cdx";
const ARQUIVO_TEXTSEARCH = "https://arquivo.pt/textsearch";
const FETCH_TIMEOUT_MS = 35_000; // answers 1-9s live 2026-12-14; fail fast, other sources merge
const CDX_HEADER = ["urlkey", "timestamp", "original", "mimetype",
  "statuscode", "digest", "length"];

// Params accepted on the query string. cf-turnstile-response /
// cf-turnstile-idem are consumed by verifyTurnstile and never
// forwarded to arquivo.pt. `handle` is consumed server-side (the
// keyword URL filter) and never forwarded either.
const ALLOWED = new Set([
  "mode", "url", "q", "handle", "from", "to", "limit", "output", "language", "site", "type",
]);

function jsonError(request, message, status, extra, headers) {
  return new Response(JSON.stringify({ error: message, ...(extra || {}) }), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      ...corsHeaders(request),
      ...(headers || {}),
    },
  });
}

// Arquivo.pt CDX stores doubled slashes
// (twitter.com//jack//status//20) — same fix as
// wayback_social/arquivo.py _to_record.
function fixSlashes(url) {
  return String(url || "").replace(/(?<!:)\/{2,}/g, "/");
}

function inRange(ts, from, to) {
  const d = String(ts || "").slice(0, 8);
  if (!d) return false;
  // Bounds may arrive as 14-digit timestamps: compare by day, or a
  // 14-digit `from` lexicographically excludes its own day.
  const lo = String(from || "").slice(0, 8);
  const hi = String(to || "").slice(0, 8);
  if (lo && d < lo) return false;
  if (hi && d > hi) return false;
  return true;
}

function validDate(s) {
  if (!s) return true;
  if (!/^\d{8}$/.test(s) && !/^\d{14}$/.test(s)) return false;
  const y = +s.slice(0, 4), m = +s.slice(4, 6), d = +s.slice(6, 8);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1
    && dt.getUTCDate() === d;
}

// One Arquivo.pt CDX JSONL row -> a CDX-array row (or null).
function cdxRowToArray(row) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const url = fixSlashes(row.url || "");
  const ts = String(row.timestamp || "");
  if (!url || !ts) return null;
  return [
    row.urlkey || "",
    ts,
    url,
    row.mime || "",
    String(row.status || ""),
    row.digest || "",
    String(row.length || ""),
  ];
}

// One textsearch response_item -> a CDX-array row (or null). The
// archive link is NOT stored in the row — the web client builds
// https://arquivo.pt/wayback/<ts>/<url> from ts + original, the same
// way it builds web.archive.org links for Wayback rows.
function keywordItemToArray(item) {
  if (!item || typeof item !== "object") return null;
  const url = fixSlashes(item.originalURL || "");
  const ts = String(item.tstamp || "");
  if (!url || !ts) return null;
  return [
    "",
    ts,
    url,
    item.mimeType || "",
    String(item.status || ""),
    item.digest || "",
    "",
    "", // r[7] snapshot extra (unused here)
    String(item.snippet || item.summary || "").replace(/<[^>]*>/g, "").slice(0, 300),
    String(item.title || "").slice(0, 200),
    String(item.language || ""),
  ];
}


// Keyword paging (#115): one page is at most 500 upstream; the
// handle URL-filter + range filter run after fetching, so fetch
// wider than `limit` and page (bounded) until enough in-range,
// handle-matching rows are collected or pages run out.
export const KEYWORD_MAX_PAGES = 4;
export function keywordPageSize(limit) {
  return Math.min(500, Math.max(limit, 50));
}

async function fetchUpstream(url) {
  // AbortSignal.timeout is available in Workers and in Node 18+.
  // A hung upstream becomes a 504 with an honest error (see
  // onRequest), never a hang and never fake rows.
  const signal = typeof AbortSignal.timeout === "function"
    ? AbortSignal.timeout(FETCH_TIMEOUT_MS)
    : undefined;
  return fetch(url, {
    headers: { "User-Agent": "wayback-social/1.0" },
    signal,
  });
}

export async function onRequest(context) {
  const request = context.request;
  const reqUrl = new URL(request.url);
  const params = reqUrl.searchParams;
  const mode = params.get("mode") || "cdx";
  if (mode !== "cdx" && mode !== "keyword") {
    return jsonError(request, "mode must be cdx or keyword", 400);
  }
  const output = params.get("output");
  if (output && output !== "json") {
    return jsonError(request, "output must be json", 400);
  }
  let from = params.get("from") || "";
  const to = params.get("to") || "";
  if (!validDate(from) || !validDate(to)) {
    return jsonError(request, "from/to must be YYYYMMDD", 400);
  }
  const tierInfo = await resolveSearchTier(context.env, request);
  from = clampFromDate(tierInfo.tier, from);
  const limit = clampLimit(params.get("limit"), tierInfo.caps);
  if (limit === null) {
    return jsonError(request, "limit must be a positive integer", 400);
  }
  let target;
  let handle = "";
  let keywordScope = "";
  if (mode === "cdx") {
    const url = params.get("url");
    if (!url) return jsonError(request, "missing ?url=", 400);
    target = new URL(ARQUIVO_CDX);
    target.searchParams.set("url", url);
    target.searchParams.set("output", "json");
    target.searchParams.set("limit", String(limit));
    if (from) target.searchParams.set("from", from);
    if (to) target.searchParams.set("to", to);
  } else {
    const q = params.get("q");
    handle = (params.get("handle") || "").replace(/^@/, "");
    if (!q) return jsonError(request, "missing ?q=", 400);
    if (!isSourceEnabled(context.env, "fulltext")) {
      return jsonError(request, "The full-text part of the index didn't answer — try again", 503,
        { source_state: "didnt_answer" });
    }
    const parsed = parseKeywordQuery(q, { language: params.get("language") || "",
      site: params.get("site") || "", type: params.get("type") || "" });
    if (parsed.error) return jsonError(request, parsed.error, 400);
    keywordScope = parsed.scope;
    // Handle is an OPTIONAL filter: keyword search needs no
    // network and no handle (John, 2026-12-14).
    target = new URL(ARQUIVO_TEXTSEARCH);
    target.searchParams.set("q", parsed.q);
    if (parsed.language) target.searchParams.set("language", parsed.language);
    if (parsed.sites.length) target.searchParams.set("siteSearch", parsed.sites.join(","));
    if (parsed.type) target.searchParams.set("type", parsed.type);
    // Date range goes UPSTREAM (#115): filtering after maxItems
    // made in-range matches beyond the first page read as 0.
    // Upstream `to` completes to start-of-period, so send
    // end-of-day to include the whole `to` day.
    if (from) target.searchParams.set("from", from);
    if (to) target.searchParams.set("to",
      /^\d{8}$/.test(to) ? to + "235959" : to);
    target.searchParams.set("maxItems", String(keywordPageSize(limit)));
  }
  const botCheck = await verifyTurnstile(context.env, request);
  if (botCheck) {
    return jsonError(request, botCheck.error, 403);
  }
  if (mode === "keyword") {
    const gate = tierGate(tierInfo, "keyword_search", "Keyword search");
    if (gate) {
      const { error, ...extra } = gate.body;
      return jsonError(request, error, gate.status, extra);
    }
  }
  const limited = await checkRateLimit(context.env, request, tierInfo);
  if (limited) {
    const { error, ...extra } = limited.body;
    return jsonError(request, error, limited.status, extra, limited.headers);
  }
  let rows = [];
  // Fetch (keyword: page with offset until `limit` usable rows or
  // KEYWORD_MAX_PAGES; CDX: one fetch). Upstream errors are
  // forwarded honestly, never as fake/empty rows.
  const pages = mode === "keyword" ? KEYWORD_MAX_PAGES : 1;
  for (let page = 0; page < pages; page++) {
    if (page > 0) target.searchParams.set("offset",
      String(page * keywordPageSize(limit)));
    let res;
    try {
      res = await fetchUpstream(target.toString());
    } catch (e) {
      if (e && e.name === "AbortError") {
        return jsonError(request, "The ArchiveCheck index didn't answer in time — try again", 504, { source_state: "didnt_answer" });
      }
      return jsonError(request, "The ArchiveCheck index didn't answer — try again", 502);
    }
    if (!res.ok) {
      return jsonError(request, "The ArchiveCheck index answered HTTP " + res.status, res.status);
    }
    let pageItems = 0;
    try {
      if (mode === "cdx") {
        // JSONL — one JSON object per line (verified live 2026-11-27).
        const text = await res.text();
        let lines = 0, parsed = 0;
        for (const line of text.split("\n")) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          lines += 1;
          let row = null;
          try { row = JSON.parse(trimmed); } catch (e) { continue; }
          const arr = cdxRowToArray(row);
          if (arr) parsed += 1;
          if (arr && inRange(arr[1], from, to)) rows.push(arr);
        }
        // A 200 whose body is not JSONL at all (block/maintenance
        // page) is an error, never an honest empty — same rule the
        // CDX proxy applies to malformed JSON. Lines that parse but
        // fall outside the range stay an honest empty.
        if (lines > 0 && parsed === 0) throw new Error("unparsable body");
      } else {
        const data = await res.json();
        if (!data || !Array.isArray(data.response_items)) {
          throw new Error("unexpected keyword shape");
        }
        const items = data.response_items;
        pageItems = items.length;
        const needle = handle.toLowerCase();
        for (const item of items) {
          // URL match, not authorship: a match proves the URL
          // contains the handle, not that the handle wrote it.
          const url = String(item.originalURL || "").toLowerCase();
          if (needle && !url.includes(needle)) continue;
          const arr = keywordItemToArray(item);
          if (arr && inRange(arr[1], from, to)) rows.push(arr);
        }
      }
    } catch (e) {
      return jsonError(request, "The ArchiveCheck index answered with an unexpected format", 502);
    }
    // Stop paging when we have enough, or upstream ran dry.
    if (mode !== "keyword" || rows.length >= limit ||
        pageItems < keywordPageSize(limit)) break;
  }
  rows.sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  rows = rows.slice(0, limit);
  const gate = await broadGate(context.env, request, rows.length);
  const lockedCount = gate.lockedCount; rows = rows.slice(0, gate.allowRows);
  const headers = new Headers();
  for (const [k, v] of Object.entries(corsHeaders(request))) {
    headers.set(k, v);
  }
  headers.set("content-type", "application/json");
  headers.set("x-archivecheck-tier", tierInfo.tier);
  headers.set("x-archivecheck-source-state", rows.length ? "answered" : "answered_empty");
  if (keywordScope) headers.set("x-archivecheck-scope", keywordScope);
  if (mode === "keyword") headers.set("x-archivecheck-source-scope", sourceById("fulltext").scope);
  for (const [k,v] of Object.entries(broadHeaders(gate))) headers.set(k,v);
  headers.set("cache-control", searchCacheControl(request, rows.length && !lockedCount && mode === "cdx"));
  appendSearchVary(headers);
  return new Response(JSON.stringify([CDX_HEADER, ...rows]), {
    status: 200,
    headers,
  });
}

export { ARQUIVO_CDX, ARQUIVO_TEXTSEARCH, FETCH_TIMEOUT_MS };
