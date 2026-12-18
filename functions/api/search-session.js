// POST /api/search-session — server-authoritative tier + broad
// session (see _lib/broad-gate.js). GET /api/search-session is
// the tier check single search uses instead of localStorage.
import { resolveSearchTier, corsHeaders } from "../_lib/tier.js";
import { createSearchSession } from "../_lib/broad-gate.js";
import { checkRateLimit } from "../_lib/rate-limit.js";

export async function onRequest(context) {
  const { request, env } = context;
  const tierInfo = await resolveSearchTier(env, request);
  const headers = { "content-type": "application/json", "cache-control": "no-store",
    ...corsHeaders(request) };
  if (request.method === "GET") {
    const limited = await checkRateLimit(env, request, tierInfo, undefined, "auth");
    if (limited) return new Response(JSON.stringify(limited.body),
      { status: limited.status, headers: { ...headers, ...limited.headers } });
    return new Response(JSON.stringify(
      { tier: tierInfo.tier, caps: tierInfo.caps, source: tierInfo.source }),
      { status: 200, headers });
  }
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "POST only" }), { status: 405, headers });
  }
  const limited = await checkRateLimit(env, request, tierInfo, undefined, "auth");
  if (limited) return new Response(JSON.stringify(limited.body),
    { status: limited.status, headers: { ...headers, ...limited.headers } });
  if (!env || !env.DB) {
    // No DB: a session id that locks every row would look like
    // "no results". Unknown is a 503, never a fake session.
    return new Response(JSON.stringify(
      { error: "search sessions unavailable — try again" }),
      { status: 503, headers });
  }
  const session = await createSearchSession(env, tierInfo);
  return new Response(JSON.stringify(session), { status: 200, headers });
}
