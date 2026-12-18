// GET /api/live-posts?network=&handle=&limit=
// Live public posts (free public APIs/RSS, no key: Bluesky,
// Mastodon any instance, Reddit via Arctic Shift archive,
// Tumblr/Medium/Pinterest/YouTube RSS) as a
// merged search source: recent live posts sit beside archived
// captures so deleted-vs-live is visible in one list. Rows are
// CDX-array shape, source tagged client-side as "live"; timestamp =
// post creation time (NOT an archive capture — UI labels it).
// Verified live 2026-12-14: bsky feed + mastodon statuses ~1s.
import { resolveSearchTier, clampLimit, clampFromDate, corsHeaders, searchCacheControl, appendSearchVary } from "../_lib/tier.js";
import { verifyTurnstile } from "../_lib/turnstile.js";
import { checkRateLimit } from "../_lib/rate-limit.js";
import { broadGate, broadHeaders } from "../_lib/broad-gate.js";
import { isBlockedHost } from "../_lib/host-guard.js";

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
    // Reposts are other people's posts — never attribute to handle.
    if (!p || !p.author || String(p.author.handle||"").toLowerCase() !== String(handle).toLowerCase()) continue;
    const m = /app\.bsky\.feed\.post\/([a-z0-9]+)$/.exec(p.uri || "");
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

export const LIVE_NETWORKS = ["bluesky","mastodon","reddit","tumblr",
  "medium","pinterest","youtube"];
export function parseRssRows(xml, limit) {
  const rows = [], seen = new Set();
  const items = String(xml || "").match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/g) || [];
  for (const it of items) {
    let link = (/<link[^>]*href="([^"]+)"/.exec(it) || [])[1]
      || (/<link>([^<]+)<\/link>/.exec(it) || [])[1] || "";
    link = link.replace(/&amp;/g, "&").trim();
    if (!/^https?:\/\//.test(link) || seen.has(link)) continue;
    seen.add(link);
    const date = (/<pubDate>([^<]+)<\/pubDate>/.exec(it) || [])[1]
      || (/<published>([^<]+)<\/published>/.exec(it) || [])[1]
      || (/<updated>([^<]+)<\/updated>/.exec(it) || [])[1] || "";
    const d = new Date(date);
    const ts = isNaN(d) ? "" : d.toISOString().replace(/\D/g, "").slice(0, 14);
    rows.push(["", ts, link, "text/html", "200", "", "", ""]);
    if (rows.length >= limit) break;
  }
  return rows;
}
export function arcticRows(data) {
  const list = (data && data.data) || [];
  return (Array.isArray(list) ? list : []).filter((x) => x && x.id)
    .map((x) => ["", ts14(x.created_utc
      ? new Date(x.created_utc * 1000).toISOString() : x.created_at),
      "https://www.reddit.com" + (x.permalink ||
        ("/r/" + (x.subreddit || "all") + "/comments/" + x.id + "/")),
      "text/html", x.removed_by_category ? "404" : "200", "", "", ""]);
}
export function mastodonTarget(handle) {
  const m = /^@?([^@\s]+)(?:@([a-z0-9.-]+\.[a-z]{2,}))?$/i.exec(handle || "");
  if (!m) return null;
  const instance = (m[2] || "mastodon.social").toLowerCase();
  if (isBlockedHost(instance)) return null;
  return { user: m[1], instance };
}
export function rssUrl(network, handle) {
  const h = encodeURIComponent(handle);
  return {
    tumblr: `https://${h}.tumblr.com/rss`,
    medium: `https://medium.com/feed/@${h}`,
    pinterest: `https://www.pinterest.com/${h}/feed.rss`,
  }[network] || null;
}
async function getText(url) {
  const r = await fetch(url, {
    headers: { "User-Agent": "wayback-social/1.0" },
    signal: typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(FETCH_TIMEOUT_MS) : undefined,
  });
  if (!r.ok) throw Object.assign(new Error("upstream " + r.status), { status: r.status });
  return r.text();
}

export async function onRequest(context) {
  const request = context.request, env = context.env || {};
  const params = new URL(request.url).searchParams;
  const network = params.get("network") || "";
  const handle = (params.get("handle") || "").replace(/^@/, "");
  if (!LIVE_NETWORKS.includes(network) || !handle ||
      !/^[A-Za-z0-9_.@-]+$/.test(handle)) {
    return jsonError(request, "network and handle required", 400);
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
  let rows;
  try {
    if (network === "bluesky") {
      const actor = handle.includes(".") ? handle : handle + ".bsky.social";
      const feed = await getJson("https://public.api.bsky.app/xrpc/" +
        "app.bsky.feed.getAuthorFeed?actor=" + encodeURIComponent(actor) +
        "&limit=" + Math.min(limit, 50));
      rows = bskyRows(feed, actor);
    } else if (network === "mastodon") {
      const target = mastodonTarget(handle);
      if (!target) throw Object.assign(new Error("bad handle"), { status: 404 });
      const acct = await getJson(`https://${target.instance}/api/v1/accounts/lookup?acct=` +
        encodeURIComponent(target.user));
      const statuses = await getJson(`https://${target.instance}/api/v1/accounts/` +
        encodeURIComponent(acct.id) + "/statuses?limit=" + Math.min(limit, 40));
      rows = mastodonRows(statuses);
    } else if (network === "reddit") {
      // Reddit RSS/.json are dead logged-out (2026); Arctic Shift
      // is the free archive incl. removed posts.
      const data = await getJson(
        "https://arctic-shift.photon-reddit.com/api/posts/search?author=" +
        encodeURIComponent(handle) + "&limit=" + Math.min(limit, 100) + "&sort=desc");
      rows = arcticRows(data);
    } else if (network === "youtube") {
      let channelId = /^UC[A-Za-z0-9_-]{20,}$/.test(handle) ? handle : "";
      if (!channelId) {
        const page = await getText("https://www.youtube.com/@" +
          encodeURIComponent(handle));
        channelId = (/"channelId":"(UC[A-Za-z0-9_-]+)"/.exec(page) || [])[1] || "";
        if (!channelId) throw Object.assign(new Error("no channel"), { status: 404 });
      }
      rows = parseRssRows(await getText(
        "https://www.youtube.com/feeds/videos.xml?channel_id=" + channelId), limit);
    } else {
      rows = parseRssRows(await getText(rssUrl(network, handle)), limit);
    }
  } catch (e) {
    if (e && (e.status === 404 || (network === "bluesky" && e.status === 400))) rows = []; // no such account: honest empty (Bluesky answers 400)
    else return jsonError(request,
      "The ArchiveCheck index didn't answer — try again",
      e && e.name === "AbortError" ? 504 : 502);
  }
  // Date range (#116): live rows obey from/to like archived rows —
  // a 2020 range must not show today's posts. Free clamp applies.
  let from = params.get("from") || "";
  const to = params.get("to") || "";
  if ((from && !/^\d{8}$/.test(from)) || (to && !/^\d{8}$/.test(to))) {
    return jsonError(request, "from/to must be YYYYMMDD", 400);
  }
  from = clampFromDate(tierInfo.tier, from);
  rows = rows.filter((r) => {
    const d = String(r[1] || "").slice(0, 8);
    if (!/^\d{8}$/.test(d)) return !(from || to);
    return !(from && d < from) && !(to && d > to);
  });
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
