// GET /api/cdx?url=...&output=json&limit=... — Cloudflare Pages
// Function that proxies the Wayback Machine CDX API.
//
// WHY: archive.org sends no CORS headers, so the browser uses this
// same-origin proxy. Allowlisted params only; tier caps + rate
// limits enforced server-side (../_lib/tier.js, rate-limit.js);
// CORS reflects our own hosts only. Turnstile token (when
// configured) is verified here and never forwarded.
//
// EMPTY vs ERROR (2026-12-12): under parallel broad search the
// upstream index intermittently answers HTTP 200 with an empty
// JSON array for patterns that return rows single-threaded
// (broad @jack: 0 captures / 13 answered-empty; single X: 9).
// The old proxy streamed that empty body through AND marked it
// cacheable for 5 minutes, so a contended empty could stick.
// Now the proxy parses JSON answers and distinguishes:
//   rows        -> 200, edge-cached (Cache API + max-age)
//   empty       -> retried once (backoff + cache-buster +
//                  wider internal limit, sliced back to the
//                  caller's limit); still empty = honest 200
//                  empty, NEVER cached
//   429 / 5xx / network / malformed JSON
//               -> retried with backoff (Retry-After honoured,
//                  capped); exhausted = honest 502/504, no-store
//                  — never disguised as "no captures".
// Headers x-cdx-rows / x-cdx-attempts / x-cdx-cache make the
// distinction observable in prod without logging handles.
import { verifyTurnstile } from "../_lib/turnstile.js";
import { resolveSearchTier, clampLimit, clampFromDate, corsHeaders, searchCacheControl, appendSearchVary } from "../_lib/tier.js";
import { checkRateLimit } from "../_lib/rate-limit.js";
import { broadGate, broadHeaders } from "../_lib/broad-gate.js";

// Params forwarded to the CDX API. cf-turnstile-* and licence_key
// are consumed server-side and never forwarded.
// Client uses only url/output/limit/from/to. Resume-key paging,
// filter/collapse/matchtype/fl are stripped: they let a caller
// page past the per-search cap or reshape the query (P1 2026-12-14).
const ALLOWED = new Set(["url", "output", "limit", "from", "to"]);

const FETCH_TIMEOUT_MS = 50_000; // TOTAL budget all attempts (was 120s x3 = dead end)
const TOTAL_BUDGET_MS = 50_000;
const MAX_ATTEMPTS = 3;        // transient errors
const EMPTY_ATTEMPTS = 2;      // valid-but-empty JSON
const CACHE_TTL_S = 300;
const RETRY_BASE_MS = 400;     // env CDX_RETRY_BASE_MS overrides (tests)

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Classify a parsed CDX JSON body: data rows are arrays of >=7
// cells after the header row. A resume-key tail row (single
// string cell) is not a capture. Returns row count, or -1 when
// the body is not a CDX array at all.
export function cdxRowCount(data) {
  if (!Array.isArray(data)) return -1;
  let n = 0;
  for (const r of data.slice(1)) {
    if (Array.isArray(r) && r.length >= 7) n += 1;
  }
  return n;
}

// Keep header + at most `limit` data rows (the empty-retry asks
// upstream for a wider limit; the caller still gets only theirs).
export function sliceCdxRows(data, limit) {
  if (!Array.isArray(data) || !data.length) return data;
  const out = [data[0]];
  let kept = 0;
  const sorted = data.slice(1).slice().sort((a,b)=>String((b&&b[1])||"").localeCompare(String((a&&a[1])||"")));
  for (const r of sorted) {
    if (Array.isArray(r) && r.length >= 7) {
      if (kept >= limit) continue;
      kept += 1;
      out.push(r);
    } // resume-key tail rows are dropped, never forwarded
  }
  return out;
}

function retryDelayMs(env, attempt, res) {
  const ra = res && res.headers && res.headers.get("retry-after");
  const raMs = ra ? Number(ra) * 1000 : NaN;
  if (Number.isFinite(raMs) && raMs > 0) return Math.min(raMs, 5000);
  const base = Number(env && env.CDX_RETRY_BASE_MS) || RETRY_BASE_MS;
  return base * 2 ** (attempt - 1) + Math.floor(Math.random() * base);
}

async function fetchUpstream(target, env, budgetMs) {
  const timeoutMs = Math.max(1000, Math.min(Number(env && env.CDX_FETCH_TIMEOUT_MS) || FETCH_TIMEOUT_MS, budgetMs || FETCH_TIMEOUT_MS));
  const signal = typeof AbortSignal.timeout === "function"
    ? AbortSignal.timeout(timeoutMs) : undefined;
  return fetch(target.toString(), {
    headers: { "User-Agent": "wayback-social/1.0" },
    signal,
  });
}

export async function onRequest(context) {
  const request = context.request;
  const env = context.env || {};
  const reqUrl = new URL(request.url);
  if (!reqUrl.searchParams.get("url")) {
    return jsonError(request, "missing ?url=", 400);
  }
  const botCheck = await verifyTurnstile(env, request);
  if (botCheck) return jsonError(request, botCheck.error, 403);
  const tierInfo = await resolveSearchTier(env, request);
  const limit = clampLimit(reqUrl.searchParams.get("limit"), tierInfo.caps);
  if (limit === null) {
    return jsonError(request, "limit must be a positive integer", 400);
  }
  const limited = await checkRateLimit(env, request, tierInfo);
  if (limited) {
    const { error, ...extra } = limited.body;
    return jsonError(request, error, limited.status, extra, limited.headers);
  }
  const target = new URL("https://web.archive.org/cdx/search/cdx");
  for (const [k, v] of reqUrl.searchParams) {
    if (ALLOWED.has(k)) target.searchParams.set(k, v);
  }
  target.searchParams.set("limit", String(-limit)); // negative = most recent N, not oldest
  target.searchParams.set("from",
    clampFromDate(tierInfo.tier, target.searchParams.get("from") || ""));
  target.searchParams.set("output", "json"); // only JSON is proxied
  const wantJson = true;

  const respond = (body, status, rows, attempts, cacheState, gate) => {
    const headers = new Headers(corsHeaders(request));
    headers.set("content-type", "application/json");
    headers.set("x-archivecheck-tier", tierInfo.tier);
    for (const [k, v] of Object.entries(broadHeaders(gate))) headers.set(k, v);
    headers.set("cache-control", searchCacheControl(request,
      rows > 0 && !(gate && gate.lockedCount)));
    appendSearchVary(headers);
    headers.set("x-cdx-rows", String(rows));
    headers.set("x-cdx-attempts", String(attempts));
    headers.set("x-cdx-cache", cacheState);
    return new Response(body, { status, headers });
  };

  // Edge cache: key is the normalized upstream URL (allowlisted
  // params + clamped limit/from already applied, no credentials),
  // so tiers never share a wider answer than their cap allows.
  // Only non-empty answers are ever stored (see below).
  const cache = (typeof caches !== "undefined" && caches.default) || null;
  const cacheKey = new Request(target.toString());
  if (cache && wantJson) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const body = await hit.text();
        let parsed = null, rows = -1;
        try { parsed = JSON.parse(body); rows = cdxRowCount(parsed); } catch (e) { /* refetch */ }
        if (rows > 0) {
          const gate = await broadGate(env, request, rows);
          const out = gate.allowRows < rows ? sliceCdxRows(parsed, gate.allowRows) : parsed;
          return respond(JSON.stringify(out), 200, gate.allowRows, 0, "hit", gate);
        }
      }
    } catch (e) { /* cache is an optimisation, never a dependency */ }
  }

  let attempts = 0, empties = 0, lastError = null, lastStatus = 502;
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  while (attempts < MAX_ATTEMPTS && Date.now() < deadline) {
    attempts += 1;
    const attemptTarget = new URL(target.toString());
    if (attempts > 1) {
      // Bust any upstream edge-cached empty/error and, after an
      // empty, ask wider internally (sliced back on return): a
      // small-limit prefix scan is the shape that came back
      // empty under contention while single search found rows.
      attemptTarget.searchParams.set("_retry", String(attempts));
      if (empties > 0) {
        attemptTarget.searchParams.set("limit",
          String(-Math.min(limit * 5, 250)));
      }
    }
    let res;
    try {
      res = await fetchUpstream(attemptTarget, env, deadline - Date.now());
    } catch (e) {
      lastError = e;
      lastStatus = e && e.name === "AbortError" ? 504 : 502;
      if (lastStatus === 504) break; // timeout: other sources merge client-side
      if (attempts < MAX_ATTEMPTS && Date.now() < deadline - 2000) {
        await sleep(retryDelayMs(env, attempts, null));
        continue;
      }
      break;
    }
    if (res.status === 429 || res.status >= 500) {
      lastError = new Error("upstream HTTP " + res.status);
      lastStatus = 502;
      if (attempts < MAX_ATTEMPTS) {
        await sleep(retryDelayMs(env, attempts, res));
        continue;
      }
      break;
    }
    if (res.status !== 200) {
      // Upstream 4xx body/content-type never pass through under
      // our origin (it can name the source / carry HTML): honest
      // JSON 502, unknown not empty.
      return jsonError(request,
        "The ArchiveCheck index didn't answer — try again", 502,
        null, { "x-cdx-attempts": String(attempts) });
    }
    if (!wantJson) {
      // Non-JSON output mode: pass through uncached.
      const headers = new Headers(corsHeaders(request));
      const ct = res.headers.get("content-type");
      if (ct) headers.set("content-type", ct);
      headers.set("cache-control", "no-store");
      headers.set("x-cdx-attempts", String(attempts));
      return new Response(res.body, { status: res.status, headers });
    }
    let data;
    try {
      data = await res.json();
    } catch (e) {
      // 200 but not JSON (block/maintenance page): an error,
      // not an empty archive. Retry, then honest 502.
      lastError = new Error("upstream answered non-JSON");
      lastStatus = 502;
      if (attempts < MAX_ATTEMPTS) {
        await sleep(retryDelayMs(env, attempts, null));
        continue;
      }
      break;
    }
    const rows = cdxRowCount(data);
    if (rows < 0) {
      lastError = new Error("upstream answered unexpected format");
      lastStatus = 502;
      if (attempts < MAX_ATTEMPTS) {
        await sleep(retryDelayMs(env, attempts, null));
        continue;
      }
      break;
    }
    if (rows === 0) {
      empties += 1;
      if (empties < EMPTY_ATTEMPTS && attempts < MAX_ATTEMPTS) {
        await sleep(retryDelayMs(env, attempts, null));
        continue;
      }
      // Established empty: honest 200, never cached.
      return respond(JSON.stringify(data), 200, 0, attempts, "miss");
    }
    const sliced = sliceCdxRows(data, limit);
    const body = JSON.stringify(sliced);
    if (cache) {
      const stored = new Response(body, {
        headers: {
          "content-type": "application/json",
          "cache-control": `public, max-age=${CACHE_TTL_S}`,
        },
      });
      try {
        const put = cache.put(cacheKey, stored);
        if (context.waitUntil) context.waitUntil(put);
        else await put;
      } catch (e) { /* optimisation only */ }
    }
    const gate = await broadGate(env, request, cdxRowCount(sliced));
    const outBody = gate.allowRows < cdxRowCount(sliced)
      ? JSON.stringify(sliceCdxRows(sliced, gate.allowRows)) : body;
    return respond(outBody, 200, gate.allowRows, attempts, "miss", gate);
  }
  return jsonError(request,
    lastStatus === 504
      ? "The ArchiveCheck index didn't answer in time — try again"
      : "The ArchiveCheck index didn't answer — try again",
    lastStatus, null, { "x-cdx-attempts": String(attempts) });
}

export { FETCH_TIMEOUT_MS, TOTAL_BUDGET_MS, MAX_ATTEMPTS, EMPTY_ATTEMPTS, CACHE_TTL_S };
