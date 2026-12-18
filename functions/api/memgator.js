// GET /api/memgator?url=<exact post URL>&limit=&from=&to=
// Self-hosted MemGator (Memento aggregator, memgator.northforgelabs.dev)
// as a search source: one TimeMap query fans out to ~10 archives
// (incl. archive.today) and returns CDX-array rows; col 8 = memento URL.
// Exact-URL only (TimeMap is per-URL). Fail fast 20s: it is one of
// several merged sources, never a dead end. Verified live 2026-12-14:
// timemap jack/status/20 -> mementos from 2008 in ~6.5s.
import { resolveSearchTier, clampLimit, clampFromDate, corsHeaders, searchCacheControl, appendSearchVary } from "../_lib/tier.js";
import { verifyTurnstile } from "../_lib/turnstile.js";
import { checkRateLimit } from "../_lib/rate-limit.js";
import { broadGate, broadHeaders } from "../_lib/broad-gate.js";

const MEMGATOR_BASE = "https://memgator.northforgelabs.dev";
const FETCH_TIMEOUT_MS = 20_000;
const CDX_HEADER = ["urlkey", "timestamp", "original", "mimetype",
  "statuscode", "digest", "length"];

function jsonError(request, message, status, extra, headers) {
  return new Response(JSON.stringify({ error: message, ...(extra || {}) }), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store",
      ...corsHeaders(request), ...(headers || {}) },
  });
}

// TimeMap JSON: {mementos:{list:[{uri,datetime}]}, original_uri}
// -> CDX rows [.., timestamp14, original, "", "", "", "", mementoUri]
export function parseTimemap(data, original, from, to) {
  const list = data && data.mementos && Array.isArray(data.mementos.list)
    ? data.mementos.list : [];
  const rows = [], seen = new Set();
  for (const m of list) {
    const uri = String((m && m.uri) || "");
    const dt = String((m && m.datetime) || "");
    const ts = dt.replace(/\D/g, "").slice(0, 14);
    if (!uri || ts.length < 8 || seen.has(uri)) continue;
    seen.add(uri);
    const d = ts.slice(0, 8);
    const lo = String(from || "").slice(0, 8), hi = String(to || "").slice(0, 8);
    if ((lo && d < lo) || (hi && d > hi)) continue;
    rows.push(["", ts.padEnd(14, "0"), original, "text/html", "200", "", "", uri]);
  }
  rows.sort((a, b) => (a[1] < b[1] ? -1 : 1));
  return rows;
}

export async function onRequest(context) {
  const request = context.request, env = context.env || {};
  const params = new URL(request.url).searchParams;
  const url = params.get("url") || "";
  if (!/^https?:\/\/[^\s]+$/.test(url)) {
    return jsonError(request, "missing ?url= (exact post URL)", 400);
  }
  const botCheck = await verifyTurnstile(env, request);
  if (botCheck) return jsonError(request, botCheck.error, 403);
  const tierInfo = await resolveSearchTier(env, request);
  const limit = clampLimit(params.get("limit"), tierInfo.caps);
  if (limit === null) return jsonError(request, "limit must be a positive integer", 400);
  const limited = await checkRateLimit(env, request, tierInfo);
  if (limited) {
    const { error, ...extra } = limited.body;
    return jsonError(request, error, limited.status, extra, limited.headers);
  }
  const from = clampFromDate(tierInfo.tier, params.get("from") || "");
  const to = params.get("to") || "";
  let res;
  try {
    res = await fetch(`${MEMGATOR_BASE}/timemap/json/${url}`, {
      headers: { "User-Agent": "wayback-social/1.0", Accept: "application/json" },
      signal: typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(FETCH_TIMEOUT_MS) : undefined,
    });
  } catch (e) {
    const to504 = e && e.name === "AbortError";
    return jsonError(request, "The ArchiveCheck index didn't answer — try again",
      to504 ? 504 : 502);
  }
  if (!res.ok) {
    return jsonError(request, "The ArchiveCheck index didn't answer — try again", 502);
  }
  let data;
  try { data = await res.json(); } catch (e) {
    return jsonError(request, "The ArchiveCheck index didn't answer — try again", 502);
  }
  let rows = parseTimemap(data, url, from, to).slice(0, limit);
  const gate = await broadGate(env, request, rows.length);
  rows = rows.slice(0, gate.allowRows);
  const headers = new Headers(corsHeaders(request));
  headers.set("content-type", "application/json");
  headers.set("x-archivecheck-tier", tierInfo.tier);
  for (const [k, v] of Object.entries(broadHeaders(gate))) headers.set(k, v);
  headers.set("cache-control", searchCacheControl(request,
    rows.length && !(gate && gate.lockedCount)));
  appendSearchVary(headers);
  return new Response(JSON.stringify([CDX_HEADER, ...rows]),
    { status: 200, headers });
}
export { MEMGATOR_BASE, FETCH_TIMEOUT_MS };
