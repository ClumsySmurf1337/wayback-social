// GET /api/live-posts?network=bluesky|mastodon&handle=&limit=
// Live public posts (Bluesky / Mastodon public APIs, no key) as a
// merged search source: recent live posts sit beside archived
// captures so deleted-vs-live is visible in one list. Rows are
// CDX-array shape, source tagged client-side as "live"; timestamp =
// post creation time (NOT an archive capture — UI labels it).
// Verified live 2026-12-14: bsky feed + mastodon statuses ~1s.
import { resolveTier, clampLimit, corsHeaders, searchCacheControl, appendSearchVary } from "../_lib/tier.js";
import { verifyTurnstile } from "../_lib/turnstile.js";
import { checkRateLimit } from "../_lib/rate-limit.js";
import { broadGate, broadHeaders } from "../_lib/broad-gate.js";

const FETCH_TIMEOUT_MS = 12_000;
const CDX_HEADER = ["urlkey", "timestamp", "original", "mimetype",
  "statuscode", "digest", "length"];

function jsonError(request, message, status, extra, headers) {
  return new Response(JSON.stringify({ error: message, ...(extra || {}) }), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store",
      ...corsHeaders(request), ...(headers || {}) },
  });
}
const ts14 = (iso) => String(iso || "").replace(/\D/g, "").slice(0, 14).padEnd(14, "0");
async function getJson(url) {
  const r = await fetch(url, {
    headers: { "User-Agent": "wayback-social/1.0", Accept: "application/json" },
    signal: typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(FETCH_TIMEOUT_MS) : undefined,
  });
  if (!r.ok) throw Object.assign(new Error("upstream " + r.status), { status: r.status });
  return r.json();
}
export function bskyRows(feed, handle) {
  const rows = [];
  for (const item of (feed && feed.feed) || []) {
    const p = item && item.post;
    const m = p && /app\.bsky\.feed\.post\/([a-z0-9]+)$/.exec(p.uri || "");
    if (!m) continue;
    rows.push(["", ts14(p.record && p.record.createdAt || p.indexedAt),
      `https://bsky.app/profile/${handle}/post/${m[1]}`,
      "text/html", "200", "", "", ""]);
  }
  return rows;
}
export function mastodonRows(statuses) {
  return (Array.isArray(statuses) ? statuses : [])
    .filter((s) => s && s.url)
    .map((s) => ["", ts14(s.created_at), s.url, "text/html", "200", "", "", ""]);
}

export async function onRequest(context) {
  const request = context.request, env = context.env || {};
  const params = new URL(request.url).searchParams;
  const network = params.get("network") || "";
  const handle = (params.get("handle") || "").replace(/^@/, "");
  if (!["bluesky", "mastodon"].includes(network) || !handle) {
    return jsonError(request, "network=bluesky|mastodon and handle required", 400);
  }
  const botCheck = await verifyTurnstile(env, request);
  if (botCheck) return jsonError(request, botCheck.error, 403);
  const tierInfo = await resolveTier(env, request);
  const limit = clampLimit(params.get("limit"), tierInfo.caps);
  if (limit === null) return jsonError(request, "limit must be a positive integer", 400);
  const limited = await checkRateLimit(env, request, tierInfo);
  if (limited) {
    const { error, ...extra } = limited.body;
    return jsonError(request, error, limited.status, extra, limited.headers);
  }
  let rows;
  try {
    if (network === "bluesky") {
      const feed = await getJson("https://public.api.bsky.app/xrpc/" +
        "app.bsky.feed.getAuthorFeed?actor=" + encodeURIComponent(handle) +
        "&limit=" + Math.min(limit, 50));
      rows = bskyRows(feed, handle);
    } else {
      const acct = await getJson("https://mastodon.social/api/v1/accounts/lookup?acct=" +
        encodeURIComponent(handle));
      const statuses = await getJson("https://mastodon.social/api/v1/accounts/" +
        encodeURIComponent(acct.id) + "/statuses?limit=" + Math.min(limit, 40));
      rows = mastodonRows(statuses);
    }
  } catch (e) {
    if (e && e.status === 404) rows = []; // no such account: honest empty
    else return jsonError(request,
      "The ArchiveCheck index didn't answer — try again",
      e && e.name === "AbortError" ? 504 : 502);
  }
  rows = rows.slice(0, limit);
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
export { FETCH_TIMEOUT_MS };
