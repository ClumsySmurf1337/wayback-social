// GET /api/warp?url=...&from=...&to=...&limit=...
// NDL Japan WARP adapter (#152/#155 deferred probe 2026-12-19:
// the only pass of 8 national-archive/Memento candidates — free,
// no sign-up, TimeMap answered 222 captures for ndl.go.jp and a
// clean answered-empty for a nonexistent URL). Scope is Japanese
// public institutions: exact-URL only, no per-handle listing.
// Slow upstream (~12-14s probe) -> generous timeout; a timeout is
// didnt_answer (504 + source_state), never zero. ~10% of captures
// are premises-only and may not replay; the snapshot viewer says
// so gracefully. Public responses never name/link the upstream:
// row column 8 is our own /api/snapshot?s=6 path.
import { resolveTier, clampLimit, clampFromDate, corsHeaders, searchCacheControl, appendSearchVary } from "../_lib/tier.js";
import { verifyTurnstile } from "../_lib/turnstile.js";
import { checkRateLimit } from "../_lib/rate-limit.js";
import { broadGate, broadHeaders } from "../_lib/broad-gate.js";
import { isSourceEnabled } from "../_lib/source-registry.js";

const WARP_TIMEMAP = "https://warp.ndl.go.jp/collections/timemap/";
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
function validDate(s) {
  if (!s) return true;
  if (!/^\d{8}$/.test(s) && !/^\d{14}$/.test(s)) return false;
  const y = +s.slice(0, 4), m = +s.slice(4, 6), d = +s.slice(6, 8);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function parseDatetime(raw) {
  const ms = Date.parse((raw || "").trim());
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms), p = (n) => String(n).padStart(2, "0");
  return d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) +
    p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds());
}
// Memento TimeMap link-format -> CDX rows. Only rel="memento"
// entries count; original/timemap/timegate links are not captures.
function parseTimeMap(text, original, from, to) {
  const rows = [], seen = new Set();
  const re = /<([^>]+)>\s*;\s*rel="([^"]*)"(?:\s*;\s*datetime="([^"]*)")?/g;
  let m;
  while ((m = re.exec(String(text || ""))) !== null) {
    if (!/\bmemento\b/.test(m[2])) continue;
    const ts = parseDatetime(m[3]);
    if (from && ts && ts.slice(0, 8) < from.slice(0, 8)) continue;
    if (to && ts && ts.slice(0, 8) > to.slice(0, 8)) continue;
    if ((from || to) && !ts) continue; // undated cannot prove in-range
    const key = ts + "|" + m[1];
    if (seen.has(key)) continue;
    seen.add(key);
    const snap = "/api/snapshot?s=6&ts=" + ts + "&u=" +
      encodeURIComponent(original) + "&x=" + encodeURIComponent(m[1]);
    rows.push(["", ts, original, "", "", "", "", snap]);
  }
  rows.sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return rows;
}

export async function onRequest(context) {
  const request = context.request;
  const params = new URL(request.url).searchParams;
  const output = params.get("output");
  if (output && output !== "json") return jsonError(request, "output must be json", 400);
  let from = params.get("from") || "";
  const to = params.get("to") || "";
  if (!validDate(from) || !validDate(to)) return jsonError(request, "from/to must be YYYYMMDD", 400);
  const url = params.get("url");
  if (!url || !/^https?:\/\/[^\s<>"']{1,2000}$/.test(url))
    return jsonError(request, "missing or invalid ?url=", 400);
  if (!isSourceEnabled(context.env, "warp"))
    return jsonError(request, "Part of the ArchiveCheck index is switched off", 503,
      { source_state: "didnt_answer" });
  const tierInfo = await resolveTier(context.env, request);
  from = clampFromDate(tierInfo.tier, from);
  const limit = clampLimit(params.get("limit"), tierInfo.caps);
  if (limit === null) return jsonError(request, "limit must be a positive integer", 400);
  const botCheck = await verifyTurnstile(context.env, request);
  if (botCheck) return jsonError(request, botCheck.error, 403);
  const limited = await checkRateLimit(context.env, request, tierInfo);
  if (limited) {
    const { error, ...extra } = limited.body;
    return jsonError(request, error, limited.status, extra, limited.headers);
  }
  let res;
  try {
    const signal = typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(FETCH_TIMEOUT_MS) : undefined;
    res = await fetch(WARP_TIMEMAP + url, {
      headers: { "User-Agent": "wayback-social/1.0", Accept: "application/link-format" },
      signal,
    });
  } catch (e) {
    const timeout = e && (e.name === "AbortError" || e.name === "TimeoutError");
    return jsonError(request,
      timeout ? "The ArchiveCheck index didn't answer in time — try again"
              : "The ArchiveCheck index didn't answer — try again",
      timeout ? 504 : 502, { source_state: "didnt_answer" });
  }
  if (res.status === 404) {
    // Clean answered-empty (probe-verified), distinct from failure.
    return new Response(JSON.stringify([CDX_HEADER]), { status: 200, headers: {
      "content-type": "application/json", "cache-control": "no-store",
      "x-archivecheck-source-state": "answered_empty", ...corsHeaders(request) } });
  }
  if (!res.ok)
    return jsonError(request, "The ArchiveCheck index answered HTTP " + res.status,
      502, { source_state: "didnt_answer" });
  let text = "";
  try { text = await res.text(); } catch (e) {
    return jsonError(request, "The ArchiveCheck index answered unreadably", 502,
      { source_state: "didnt_answer" });
  }
  let rows = parseTimeMap(text, url, from, to).slice(0, limit);
  const gate = await broadGate(context.env, request, rows.length);
  const lockedCount = gate.lockedCount; rows = rows.slice(0, gate.allowRows);
  const headers = new Headers();
  for (const [k, v] of Object.entries(corsHeaders(request))) headers.set(k, v);
  headers.set("content-type", "application/json");
  headers.set("x-archivecheck-tier", tierInfo.tier);
  headers.set("x-archivecheck-source-state", rows.length ? "answered" : "answered_empty");
  for (const [k, v] of Object.entries(broadHeaders(gate))) headers.set(k, v);
  headers.set("cache-control", searchCacheControl(request, rows.length && !lockedCount));
  appendSearchVary(headers);
  return new Response(JSON.stringify([CDX_HEADER, ...rows]), { status: 200, headers });
}
export { WARP_TIMEMAP, FETCH_TIMEOUT_MS, parseTimeMap, parseDatetime };
