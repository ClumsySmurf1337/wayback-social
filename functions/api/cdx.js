// GET /api/cdx?url=...&output=json&limit=... — Cloudflare Pages
// Function that proxies the Wayback Machine CDX API.
//
// WHY: the browser page talks to web.archive.org directly, and
// archive.org does not send CORS headers — a live search from the
// deployed site fails in the browser (verified 2026-11-26 on
// deletedproof.northforgelabs.dev) and the page falls back to demo
// data. Same-origin /api/cdx has no CORS problem; the package is
// unaffected (it calls CDX directly, no browser involved).
//
// SAFETY: allowlisted query params only, no credentials, no POST,
// no request body is forwarded, responses are public and cached
// 5 minutes at the edge. Caps + rate limits are enforced server-side
// (../_lib/tier.js + ../_lib/rate-limit.js): `limit` is clamped to
// the caller's tier archive_limit (anonymous = Free 25) and hourly
// per-IP/per-licence buckets bound abuse of the shared 100k/day
// Functions budget. CORS reflects our own hosts only.
//
// TURNSTILE (bot check, web/turnstile.js): when the
// TURNSTILE_SECRET_KEY env var is set, every request must carry a
// cf-turnstile-response token (+ cf-turnstile-idem, one idempotency
// key per search). The token is verified by the shared verifier in
// ../_lib/turnstile.js and is NEVER forwarded to archive.org. When
// the secret is not set, the proxy works exactly as before (no bot
// check) — that is the state until the human step in
// docs/clerk-auth.md §6.
import { verifyTurnstile } from "../_lib/turnstile.js";
import { resolveTier, clampLimit, clampFromDate, corsHeaders } from "../_lib/tier.js";
import { checkRateLimit } from "../_lib/rate-limit.js";

// Params forwarded to the CDX API. cf-turnstile-response /
// cf-turnstile-idem are deliberately NOT here — they are consumed
// by verifyTurnstile and never leave Cloudflare. licence_key is
// consumed by resolveTier and never forwarded either.
const ALLOWED = new Set([
  "url", "output", "limit", "from", "to", "collapse", "matchtype",
  "showResumeKey", "resumptionKey", "filter", "fl",
]);

const FETCH_TIMEOUT_MS = 120_000;

function jsonError(request, message, status, extra, headers) {
  return new Response(JSON.stringify({ error: message, ...(extra || {}) }), {
    status,
    headers: {
      "content-type": "application/json",
      ...corsHeaders(request),
      ...(headers || {}),
    },
  });
}

export async function onRequest(context) {
  const request = context.request;
  const reqUrl = new URL(request.url);
  if (!reqUrl.searchParams.get("url")) {
    return jsonError(request, "missing ?url=", 400);
  }
  const botCheck = await verifyTurnstile(context.env, request);
  if (botCheck) {
    return jsonError(request, botCheck.error, 403);
  }
  const tierInfo = await resolveTier(context.env, request);
  const limit = clampLimit(reqUrl.searchParams.get("limit"), tierInfo.caps);
  if (limit === null) {
    return jsonError(request, "limit must be a positive integer", 400);
  }
  const limited = await checkRateLimit(context.env, request, tierInfo);
  if (limited) {
    const { error, ...extra } = limited.body;
    return jsonError(request, error, limited.status, extra, limited.headers);
  }
  const target = new URL("https://web.archive.org/cdx/search/cdx");
  for (const [k, v] of reqUrl.searchParams) {
    if (ALLOWED.has(k)) target.searchParams.set(k, v);
  }
  // Always send the clamped limit — an absent limit would return
  // every capture, far past the tier cap.
  target.searchParams.set("limit", String(limit));
  target.searchParams.set("from", clampFromDate(tierInfo.tier, target.searchParams.get("from") || ""));
  let res;
  try {
    const signal = typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(FETCH_TIMEOUT_MS)
      : undefined;
    res = await fetch(target.toString(), {
      headers: { "User-Agent": "wayback-social/1.0" },
      signal,
    });
  } catch (e) {
    if (e && e.name === "AbortError") {
      return jsonError(request,
        "Wayback CDX didn't answer in time — try again", 504);
    }
    return jsonError(request,
      "Wayback CDX didn't answer: " +
        (e && e.message ? e.message : "fetch failed"), 502);
  }
  const headers = new Headers();
  for (const [k, v] of Object.entries(corsHeaders(request))) {
    headers.set(k, v);
  }
  const ct = res.headers.get("content-type");
  if (ct) headers.set("content-type", ct);
  headers.set("cache-control", "public, max-age=300");
  return new Response(res.body, { status: res.status, headers });
}

export { FETCH_TIMEOUT_MS };
