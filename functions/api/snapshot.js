// GET /api/snapshot?s=<code>&ts=<14-digit>&u=<original>&x=<extra>
// Own-domain snapshot viewer (John, 2026-12-14): results and
// reports must never link or name an upstream archive. The code
// is opaque (1..5, no source name in the URL); this function
// fetches the capture server-side, rewrites upstream snapshot
// links back to this route, strips upstream toolbars, and serves
// it sandboxed (no scripts) under our domain with an
// ArchiveCheck banner. SSRF guard: upstream host is chosen by
// code from a fixed table; the memgator memento URI (x, code 5)
// must be on an archive-host allowlist. Original URL is only
// ever appended to a fixed upstream prefix, never fetched raw.
import { resolveTier } from "../_lib/tier.js";
import { checkRateLimit } from "../_lib/rate-limit.js";

const TIMEOUT_MS = 25_000;
const MAX_BYTES = 8 * 1024 * 1024;

// #147 truncation honesty: read at most MAX_BYTES+1 bytes so an
// oversize / endless upstream body is detected as PARTIAL instead
// of being silently .slice()d and served (and publicly cached for
// a day) as if it were the complete capture. `declared` is the
// upstream Content-Length when present: receiving fewer bytes
// than declared is also an incomplete capture, never "complete".
export async function readCapped(res, maxBytes = MAX_BYTES) {
  const declared = Number(res.headers.get("content-length") || 0) || null;
  if (!res.body || typeof res.body.getReader !== "function") {
    const buf = typeof res.arrayBuffer === "function"
      ? new Uint8Array(await res.arrayBuffer())
      : new TextEncoder().encode(await res.text());
    const truncated = buf.byteLength > maxBytes;
    return { bytes: truncated ? buf.slice(0, maxBytes) : buf,
      truncated, declared,
      incomplete: truncated || (declared != null && buf.byteLength < declared) };
  }
  const reader = res.body.getReader();
  const chunks = []; let total = 0; let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    if (total + value.byteLength > maxBytes) {
      const keep = maxBytes - total;
      if (keep > 0) chunks.push(value.slice(0, keep));
      total = maxBytes; truncated = true;
      try { await reader.cancel(); } catch (e) { /* already closed */ }
      break;
    }
    chunks.push(value); total += value.byteLength;
  }
  const bytes = new Uint8Array(total); let off = 0;
  for (const c of chunks) { bytes.set(c, off); off += c.byteLength; }
  return { bytes, truncated, declared,
    incomplete: truncated || (declared != null && total < declared) };
}
export const PARTIAL_NOTICE =
  "Partial capture — this snapshot is incomplete: it was truncated " +
  "at the viewer's size limit (or the index sent fewer bytes than " +
  "promised), so the rest of the page is not shown. Do not treat " +
  "what is missing here as missing from the original post.";
const ARCHIVE_HOST_SUFFIXES = [
  "archive.org", "arquivo.pt", "ghostarchive.org", "archive.today",
  "archive.ph", "archive.md", "archive.is", "archive.li",
  "archive.vn", "archive.fo", "perma.cc", "swap.stanford.edu", "warp.ndl.go.jp",
  "bibnum.bnf.fr", "arquivo.pt", "commoncrawl.org",
];

export function upstreamFor(s, ts, u, x) {
  if (!/^\d{4,14}$/.test(ts || "") && s !== "3" && s !== "5" && s !== "6") return null;
  if (u && !/^https?:\/\/[^\s<>"']{1,2000}$/.test(u)) return null;
  switch (s) {
    case "1": return u ? "https://web.archive.org/web/" + ts + "/" + u : null;
    case "2": return u ? "https://arquivo.pt/wayback/" + ts + "/" + u : null;
    case "3":
      if (/^[A-Za-z0-9_-]{1,64}$/.test(x || ""))
        return "https://ghostarchive.org/archive/" + x;
      return u ? "https://ghostarchive.org/search?term=" +
        encodeURIComponent(u) : null;
    case "4": {
      if (x && !/^[A-Z0-9-]{4,40}$/.test(x)) return null; // never silently swap crawls
      const crawl = x || "CC-MAIN-2026-47";
      return u ? "https://index.commoncrawl.org/" + crawl +
        "-index?url=" + encodeURIComponent(u) + "&output=json" : null;
    }
    case "5": {
      try {
        const m = new URL(x || "");
        if (m.protocol !== "https:" && m.protocol !== "http:") return null;
        if (m.username || m.password || m.port) return null;
        const host = m.hostname.toLowerCase();
        if (!ARCHIVE_HOST_SUFFIXES.some((suf) =>
          host === suf || host.endsWith("." + suf))) return null;
        return m.toString();
      } catch (e) { return null; }
    }
    case "6": {
      // WARP memento URI: fixed-host allowlist only (SSRF guard).
      try {
        const m = new URL(x || "");
        if (m.protocol !== "https:" || m.username || m.password || m.port) return null;
        if (m.hostname.toLowerCase() !== "warp.ndl.go.jp") return null;
        return m.toString();
      } catch (e) { return null; }
    }
    default: return null;
  }
}

function ownLink(code, ts, orig, extra) {
  const p = new URLSearchParams({ s: code, ts: ts || "", u: orig || "" });
  if (extra) p.set("x", extra);
  return "/api/snapshot?" + p.toString();
}

// Rewrite upstream snapshot URLs in served HTML back to this
// route and drop upstream toolbar/banner markup, so no upstream
// domain or name is linked or shown in the viewer.
export function rewriteHtml(html) {
  let out = String(html || "");
  out = out.replace(/<!--\s*BEGIN WAYBACK TOOLBAR INSERT[\s\S]*?<!--\s*END WAYBACK TOOLBAR INSERT\s*-->/gi, "");
  out = out.replace(/<div[^>]+id=["'](?:wm-ipp-base|donato|arquivo-toolbar)["'][\s\S]*?<\/div>\s*<\/div>/gi, "");
  out = out.replace(/https?:\/\/web\.archive\.org\/web\/(\d{4,14})(?:[a-z]{2}_)?\/(https?:\/\/[^"'\s<>]+)/gi,
    (m, ts, orig) => ownLink("1", ts, orig.replace(/&amp;/g, "&")));
  out = out.replace(/https?:\/\/arquivo\.pt\/(?:wayback|noFrame\/replay)\/(\d{4,14})\/(https?:\/\/[^"'\s<>]+)/gi,
    (m, ts, orig) => ownLink("2", ts, orig.replace(/&amp;/g, "&")));
  out = out.replace(/https?:\/\/ghostarchive\.org\/archive\/([A-Za-z0-9_-]{1,64})/gi,
    (m, id) => ownLink("3", "", "", id));
  out = out.replace(/https?:\/\/index\.commoncrawl\.org\/[^\s"'<>]+/gi, "#");
  // Remaining bare upstream references (assets are blocked by CSP
  // anyway): neutralise so the page never names a source.
  out = out.replace(/web\.archive\.org|arquivo\.pt|ghostarchive\.org|index\.commoncrawl\.org/gi, "archivecheck.invalid");
  out = out.replace(/Wayback Machine|Arquivo\.pt|Ghostarchive|Common Crawl/gi, "ArchiveCheck index");
  return out;
}

function esc(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;")
    .replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function fmtTs(ts) {
  return /^\d{14}$/.test(ts || "")
    ? ts.slice(0, 4) + "-" + ts.slice(4, 6) + "-" + ts.slice(6, 8) +
      " " + ts.slice(8, 10) + ":" + ts.slice(10, 12) + " UTC"
    : "date not recorded";
}
function errorPage(status, msg) {
  return new Response("<!DOCTYPE html><html><head><meta charset=utf-8>" +
    "<meta name=viewport content='width=device-width,initial-scale=1'>" +
    "<title>Archived snapshot — ArchiveCheck</title></head>" +
    "<body style='font-family:system-ui,sans-serif;margin:2em;max-width:720px'>" +
    "<h1>Archived snapshot</h1><p>" + esc(msg) + "</p>" +
    "<p><a href='/'>Back to ArchiveCheck search</a></p></body></html>", {
    status,
    headers: { "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

export async function onRequest(context) {
  const request = context.request, env = context.env || {};
  if (request.method !== "GET" && request.method !== "HEAD")
    return errorPage(405, "Method not allowed.");
  const p = new URL(request.url).searchParams;
  const s = p.get("s") || "", ts = p.get("ts") || "";
  const u = p.get("u") || "", x = p.get("x") || "";
  const upstream = upstreamFor(s, ts, u, x);
  if (!upstream) return errorPage(400, "That snapshot link is incomplete.");
  // Shared report links must open without a bot check; the coarse
  // per-IP rate limit still applies.
  try {
    const tierInfo = await resolveTier(env, request);
    const limited = await checkRateLimit(env, request, tierInfo, null, "snapshot");
    if (limited) return errorPage(429, "Too many snapshot views — try again in a bit.");
  } catch (e) { /* limiting must never break a snapshot */ }
  let res;
  try {
    // Manual redirects: every hop must stay on an archive host.
    // redirect:"follow" would let an allowlisted host bounce the
    // fetch to an arbitrary (incl. internal) address.
    let target = upstream;
    for (let hop = 0; hop <= 5; hop++) {
      res = await fetch(target, {
        headers: { "User-Agent": "ArchiveCheck/1.0 (+https://archivecheck.northforgelabs.dev)",
          Accept: "text/html,application/json,text/plain,image/*,*/*" },
        redirect: "manual",
        signal: typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(TIMEOUT_MS) : undefined,
      });
      if (![301, 302, 303, 307, 308].includes(res.status)) break;
      const loc = res.headers.get("location");
      if (!loc || hop === 5) { res = null; break; }
      const next = new URL(loc, target);
      const host = next.hostname.toLowerCase();
      if ((next.protocol !== "https:" && next.protocol !== "http:")
        || next.username || next.password || next.port
        || !ARCHIVE_HOST_SUFFIXES.some((suf) =>
          host === suf || host.endsWith("." + suf))) { res = null; break; }
      target = next.toString();
    }
  } catch (e) {
    return errorPage(502, "The ArchiveCheck index couldn't load this capture right now — try again in a minute.");
  }
  if (!res)
    return errorPage(502, "The ArchiveCheck index couldn't load this capture right now — try again in a minute.");
  if (res.status === 404)
    return errorPage(404, "That capture isn't in the ArchiveCheck index.");
  if (!res.ok)
    return errorPage(502, "The ArchiveCheck index couldn't load this capture right now — try again in a minute.");
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  const headers = {
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "cache-control": "public, max-age=86400",
    // Archived pages are untrusted: no scripts, no forms, no
    // framing us; images/styles/fonts may load, links need a click.
    "content-security-policy":
      "sandbox allow-top-navigation-by-user-activation; default-src 'none'; " +
      "img-src https: data:; style-src 'unsafe-inline' https:; " +
      "font-src https: data:; media-src https:; base-uri 'none'; form-action 'none'",
  };
  if (!ct.includes("application/json") && !ct.includes("text/plain")
      && !ct.includes("text/html") && !ct.startsWith("image/"))
    return errorPage(502, "That capture isn't a viewable page.");
  let capped;
  try { capped = await readCapped(res); }
  catch (e) {
    return errorPage(502, "The ArchiveCheck index couldn't load this capture right now — try again in a minute.");
  }
  // A partial capture must never be cached/shared as complete.
  const partialHeaders = capped.incomplete
    ? { "cache-control": "no-store",
        "x-archivecheck-snapshot-complete": "false",
        "x-archivecheck-snapshot-partial": "true" }
    : { "x-archivecheck-snapshot-complete": "true" };
  if (ct.startsWith("image/")) {
    // An image cannot carry a partial banner: refuse a truncated
    // one honestly instead of serving a silently broken picture.
    if (capped.incomplete)
      return errorPage(502, "That capture is incomplete (too large or cut off) and can't be shown whole here.");
    return new Response(capped.bytes, { status: 200,
      headers: { ...headers, ...partialHeaders, "content-type": ct } });
  }
  const text = new TextDecoder("utf-8", { fatal: false }).decode(capped.bytes);
  if (ct.includes("application/json") || ct.includes("text/plain")) {
    const notice = capped.incomplete
      ? "ArchiveCheck — " + PARTIAL_NOTICE + "\n\n" : "";
    return new Response(notice + rewriteHtml(text), {
      status: 200,
      headers: { ...headers, ...partialHeaders,
        "content-type": "text/plain; charset=utf-8" },
    });
  }
  let html = rewriteHtml(text);
  const banner = "<div style='font-family:system-ui,sans-serif;background:#111827;" +
    "color:#fff;padding:10px 16px;font-size:14px;position:relative;z-index:2147483647'>" +
    "<b>ArchiveCheck</b> · Archived snapshot · captured " + esc(fmtTs(ts)) +
    (u ? " · original: <a style='color:#93c5fd' href='" + esc(u) +
      "' rel='noopener'>" + esc(u) + "</a>" : "") +
    " · <a style='color:#93c5fd' href='/'>Search</a>" +
    (capped.incomplete
      ? "<div role='alert' style='margin-top:8px;background:#7f1d1d;color:#fff;" +
        "padding:8px 10px;border-radius:6px'><b>Partial capture — incomplete.</b> " +
        esc(PARTIAL_NOTICE) + "</div>"
      : "") +
    "</div>";
  html = /<body[^>]*>/i.test(html)
    ? html.replace(/<body[^>]*>/i, (m) => m + banner)
    : banner + html;
  return new Response(html, { status: 200,
    headers: { ...headers, ...partialHeaders,
      "content-type": "text/html; charset=utf-8" } });
}
export { ARCHIVE_HOST_SUFFIXES, TIMEOUT_MS, MAX_BYTES };
