// GET /api/commoncrawl?url=...&from=...&to=...&limit=...&crawl=...
// Cloudflare Pages Function that proxies the The ArchiveCheck index —
// the fourth archive source for the web console (issue #8,
// Track L). Async by design: the index is slow and flaky.
//
// WHY: Common Crawl holds captures of pages the other archives
// missed, and its index answers URL-prefix queries (verified live
// 2026-11-27: example.com -> 134 captures in CC-MAIN-2026-47).
// The index 504s/502s on most attempts at bad times (Track B
// proved the async flow end-to-end: queue -> 504 -> retry -> done),
// so this Function retries with backoff inside one call instead
// of failing on the first 504.
//
// WHAT IT RETURNS: CDX-array rows, the same shape as /api/cdx —
// a header row, then [urlkey, timestamp, original, mimetype,
// statuscode, digest, length, crawl]. The 8th column is the
// Common-Crawl-only extension: the crawl id (e.g.
// CC-MAIN-2026-47), because the page builds the index-record
// link from it (see web/commoncrawl.js archiveLink) — Common
// Crawl has no replay URL, so the snapshot link points at the
// index record itself, honestly labelled.
//
// THE `url` PARAM: a URL pattern with a trailing `/*` (the web
// console's per-handle patterns, e.g. twitter.com/jack/status/*)
// or an exact URL. The index does NOT want the `*`: with
// matchType=prefix the prefix is the URL WITHOUT the wildcard
// (verified live 2026-11-27: `url=example.com/*&matchType=prefix`
// -> 404, `url=example.com&matchType=prefix` -> 200, 278 rows).
// The Function strips `*` and sends matchType=prefix for
// patterns; a bare URL is queried exact (no matchType).
//
// RETRY: up to 3 attempts, 15s per-attempt upstream timeout,
// backoff 2s then 8s between attempts (worst case ~55s wall
// clock — inside the client's 120s bound; a Pages Function
// waiting on I/O does not burn CPU). A 404 is definitive ("no
// captures") and returns header-only immediately — it is NOT
// retried and NOT an error. After all attempts fail, the answer
// is an honest 504 (timeouts) or 502 (last upstream status),
// never fake rows.
//
// SAFETY: allowlisted query params only; `crawl` is validated
// against ^CC-MAIN-\d{4}-\d{2}$ (it goes into the URL path —
// anything else is a 400). No credentials, no POST, no request
// body is forwarded, responses are public and cached 5 minutes
// at the edge. Common Crawl is free, no key.
//
// TURNSTILE: mirrors functions/api/cdx.js verifyTurnstile (kept
// in sync by hand — if it changes, change both; extracting a
// shared _lib/turnstile.js is the follow-up). When
// TURNSTILE_SECRET_KEY is not set, the proxy is open — that is
// the state until the human step in docs/clerk-auth.md §6.
import { resolveSearchTier, clampLimit, clampFromDate, corsHeaders, searchCacheControl, appendSearchVary } from "../_lib/tier.js";
import { verifyTurnstile } from "../_lib/turnstile.js";
import { checkRateLimit } from "../_lib/rate-limit.js";
import { broadGate, broadHeaders } from "../_lib/broad-gate.js";


const CC_INDEX_BASE = "https://index.commoncrawl.org";
const DEFAULT_CRAWL = "CC-MAIN-2026-47";
const CRAWL_RE = /^CC-MAIN-\d{4}-\d{2}$/;
const FETCH_TIMEOUT_MS = 8_000;
const MAX_ATTEMPTS = 2;
const BACKOFF_MS = [1000];
const CDX_HEADER = ["urlkey", "timestamp", "original", "mimetype",
  "statuscode", "digest", "length"];

const ALLOWED = new Set(["url", "from", "to", "limit", "crawl", "output"]);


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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

// One index JSONL row -> a CDX-array row (or null). The crawl id
// rides in the 8th column for the client's index-record link.
function indexRowToArray(row, crawl) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const url = String(row.url || "");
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
    crawl,
  ];
}

function parseIndexJsonl(text, crawl, from, to) {
  const rows = [];
  for (const line of String(text || "").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let row = null;
    try { row = JSON.parse(trimmed); } catch (e) { continue; }
    const arr = indexRowToArray(row, crawl);
    if (arr && inRange(arr[1], from, to)) rows.push(arr);
  }
  rows.sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return rows;
}

// How many lines parse to a real index row (before the range
// filter). A 200 with an empty/garbage body is a degraded index
// answer, not "no captures" — that definitive answer is the 404
// above. Rows that parse but fall outside the range are honest.
function indexJsonlParseable(text, crawl) {
  let n = 0;
  for (const line of String(text || "").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try { if (indexRowToArray(JSON.parse(trimmed), crawl)) n += 1; }
    catch (e) { /* unparsable line */ }
  }
  return n;
}

// Build the index URL for one attempt. Patterns carry a trailing
// /* — the index wants the bare prefix with matchType=prefix.
// A bare URL is queried exact (no matchType).
function indexUrl(url, crawl) {
  const hasWildcard = url.includes("*");
  const clean = url.replace(/\*/g, "");
  const target = new URL(`${CC_INDEX_BASE}/${crawl}-index`);
  target.searchParams.set("url", clean);
  if (hasWildcard) target.searchParams.set("matchType", "prefix");
  target.searchParams.set("output", "json");
  return target.toString();
}

async function fetchAttempt(target) {
  const signal = typeof AbortSignal.timeout === "function"
    ? AbortSignal.timeout(FETCH_TIMEOUT_MS)
    : undefined;
  return fetch(target, {
    headers: { "User-Agent": "wayback-social/1.0" },
    signal,
  });
}

export async function onRequest(context) {
  const request = context.request;
  const reqUrl = new URL(request.url);
  const params = reqUrl.searchParams;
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
  const crawl = params.get("crawl") || DEFAULT_CRAWL;
  if (!CRAWL_RE.test(crawl)) {
    return jsonError(request, "crawl must look like CC-MAIN-2026-47", 400);
  }
  const url = params.get("url");
  if (!url) return jsonError(request, "missing ?url=", 400);
  const botCheck = await verifyTurnstile(context.env, request);
  if (botCheck) {
    return jsonError(request, botCheck.error, 403);
  }
  const limited = await checkRateLimit(context.env, request, tierInfo);
  if (limited) {
    const { error, ...extra } = limited.body;
    return jsonError(request, error, limited.status, extra, limited.headers);
  }
  const target = indexUrl(url, crawl);
  let lastStatus = 0;
  let sawTimeout = false;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) await sleep(BACKOFF_MS[attempt - 1] || 8000);
    let res;
    try {
      res = await fetchAttempt(target);
    } catch (e) {
      if (e && e.name === "AbortError") sawTimeout = true;
      if (attempt === MAX_ATTEMPTS - 1) break;
      continue;
    }
    if (res.status === 404) {
      // Definitive: the index has no captures for this URL.
      // Honest empty — header only, not an error, not retried.
      return okResponse(request, []);
    }
    if (!res.ok) {
      lastStatus = res.status;
      if (attempt === MAX_ATTEMPTS - 1) break;
      continue;
    }
    let text = "";
    try {
      text = await res.text();
    } catch (e) {
      lastStatus = 502;
      if (attempt === MAX_ATTEMPTS - 1) break;
      continue;
    }
    if (!text.trim() || indexJsonlParseable(text, crawl) === 0) {
      lastStatus = 502;
      if (attempt === MAX_ATTEMPTS - 1) break;
      continue;
    }
    let rows = parseIndexJsonl(text, crawl, from, to).slice(0, limit);
    const gate = await broadGate(context.env, request, rows.length);
    rows = rows.slice(0, gate.allowRows);
    return okResponse(request, rows, gate, tierInfo.tier);
  }
  if (sawTimeout) {
    return jsonError(request, "The ArchiveCheck index didn't answer in time — try again", 504);
  }
  return jsonError(request, 
    "The ArchiveCheck index answered HTTP " + (lastStatus || 502) + " — try again",
    lastStatus >= 500 ? lastStatus : 502);
}

function okResponse(request, rows, gate, tier) {
  const headers = new Headers();
  for (const [k, v] of Object.entries(corsHeaders(request))) {
    headers.set(k, v);
  }
  headers.set("content-type", "application/json");
  if (tier) headers.set("x-archivecheck-tier", tier);
  for (const [k,v] of Object.entries(broadHeaders(gate))) headers.set(k,v);
  headers.set("cache-control", searchCacheControl(request, rows.length && !(gate && gate.lockedCount)));
  appendSearchVary(headers);
  return new Response(JSON.stringify([CDX_HEADER, ...rows]), {
    status: 200,
    headers,
  });
}

export { CC_INDEX_BASE, DEFAULT_CRAWL, FETCH_TIMEOUT_MS, MAX_ATTEMPTS, indexUrl, parseIndexJsonl };
