// Shared Turnstile (bot check) verification for Pages Functions —
// the one place that knows how a token proves itself, so /api/cdx
// and /api/arquivo never drift apart (they used to carry identical
// copies, kept in sync by hand — Track K extracted it, following
// the verify-key.js precedent).
//
// verifyTurnstile(env, request) returns:
//   null — the check passed, Turnstile is not configured
//   (no TURNSTILE_SECRET_KEY env var: the proxy works exactly as
//   before, open — that is the state until the human step in
//   docs/clerk-auth.md §6), or the bot check is switched off
//   (TURNSTILE_DISABLED=1 env var — John's call 2026-12-11 while
//   the widget config is sorted; /api/config then reports no site
//   key and web/config.js has enabled:false, so no token is sent.
//   Remove the env var + flip enabled back to re-enable).
//   { ok: false, error } — the caller answers 403 with the error.
//
// The token (cf-turnstile-response) + idempotency key
// (cf-turnstile-idem, one per search — Turnstile tokens are
// single-use, so repeated validations of the same token with the
// same key return the cached outcome) ride on the query string and
// are consumed here, NEVER forwarded to the archive. The token is
// verified against Cloudflare's siteverify endpoint.
//
// NOTE: files under functions/_lib/ are ignored by the Pages
// Functions router (underscore prefix) — this is not a route.
import { verifyJwtSignature, bearerToken } from "./clerk-session.js";
const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export async function verifyTurnstile(env, request) {
  if (env && env.TURNSTILE_DISABLED === "1") return null; // switched off (2026-12-11)
  if (!env || !env.TURNSTILE_SECRET_KEY) return null; // not configured — open
  // Signed-in users skip the bot check: a verified Clerk JWT is
  // stronger proof than Turnstile, and a Turnstile timeout must
  // never dead-end a paying/admin search (John 2026-12-14).
  // Rate limits + tier caps still apply downstream.
  try {
    const bearer = bearerToken(request);
    if (bearer) { await verifyJwtSignature(env, bearer); return null; }
  } catch (e) { /* fall through to Turnstile */ }
  const reqUrl = new URL(request.url);
  const token = reqUrl.searchParams.get("cf-turnstile-response");
  if (!token) {
    return { ok: false, error: "bot check required — run the search from the site" };
  }
  const idem = reqUrl.searchParams.get("cf-turnstile-idem") || undefined;
  const form = new URLSearchParams();
  form.set("secret", env.TURNSTILE_SECRET_KEY);
  form.set("response", token);
  if (idem) form.set("idempotency_key", idem);
  let res;
  try {
    // Bounded: a hung siteverify used to hang every proxy call in
    // the search. One retry on transient failure (same idem key,
    // so a duplicate validation returns the cached outcome).
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const signal = typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(8000) : undefined;
        res = await fetch(TURNSTILE_VERIFY_URL, { method: "POST", body: form, signal });
        break;
      } catch (e) {
        if (attempt === 1) throw e;
      }
    }
  } catch (e) {
    return { ok: false, error: "bot check could not be verified — try again" };
  }
  let data = {};
  try { data = await res.json(); } catch (e) {}
  if (!data.success) {
    return { ok: false, error: "bot check failed — are you human? Try again." };
  }
  return null;
}
