// Shared Clerk session verification for Pages Functions.
//
// AUTH (hardened 2026-12-14): the session JWT's RS256 signature
// is verified against Clerk's JWKS before anything in it is
// trusted. Previously only sid/sub were decoded and the sid was
// looked up via the Backend API — a forged token carrying a real
// sid+sub (and a far-future exp) would have passed. Now:
//   1. header alg must be RS256, kid must resolve in the JWKS of
//      an allowed issuer, signature must verify (WebCrypto);
//   2. iss must be the issuer for this environment — derived from
//      CLERK_PUBLISHABLE_KEY (pk_live -> clerk.northforgelabs.dev,
//      pk_test -> the dev instance), so a dev token never works
//      in prod or vice versa. CLERK_ISSUER env overrides (tests);
//   3. exp required and enforced (60s skew), nbf enforced;
//   4. sid still checked active via Backend API (revocation).
// JWKS is cached in-isolate for 1h; an unknown kid refetches once
// (key rotation). JWKS unreachable = 503 (fail closed, never
// accept unverified). verifyClerkSession returns {userId,email}
// or throws {status,message}.
const KNOWN_ISSUERS = [
  "https://clerk.northforgelabs.dev",
  "https://beloved-gazelle-4678.clerk.accounts.dev",
];
const JWKS_TTL_MS = 60 * 60 * 1000;
const jwksCache = new Map(); // url -> {keys, expires}

function b64urlToBytes(str) {
  let s = String(str).replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function decodePart(part) {
  try { return JSON.parse(new TextDecoder().decode(b64urlToBytes(part))); }
  catch (e) { return null; }
}

// pk_live_<b64(host$)> / pk_test_<b64(host$)> -> https://host
export function issuerFromPublishableKey(pk) {
  const m = String(pk || "").match(/^pk_(?:live|test)_(.+)$/);
  if (!m) return null;
  try {
    const host = new TextDecoder().decode(b64urlToBytes(m[1]))
      .replace(/\$$/, "").trim().toLowerCase();
    return /^[a-z0-9.-]+$/.test(host) ? "https://" + host : null;
  } catch (e) { return null; }
}

export function allowedIssuers(env) {
  if (env && env.CLERK_ISSUER) return [String(env.CLERK_ISSUER).replace(/\/$/, "")];
  const derived = issuerFromPublishableKey(
    env && (env.CLERK_PUBLISHABLE_KEY || env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY));
  return derived ? [derived] : KNOWN_ISSUERS;
}

async function fetchJwks(url) {
  const hit = jwksCache.get(url);
  if (hit && hit.expires > Date.now()) return hit.keys;
  let res;
  try { res = await fetch(url); } catch (e) {
    throw { status: 503, message: "sign-in verification unavailable — try again" };
  }
  if (!res.ok) throw { status: 503, message: "sign-in verification unavailable — try again" };
  const body = await res.json().catch(() => null);
  const keys = body && Array.isArray(body.keys) ? body.keys : [];
  jwksCache.set(url, { keys, expires: Date.now() + JWKS_TTL_MS });
  return keys;
}

export async function verifyJwtSignature(env, token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw { status: 401, message: "invalid session token" };
  const header = decodePart(parts[0]);
  const payload = decodePart(parts[1]);
  if (!header || !payload || header.alg !== "RS256" || !header.kid ||
      !payload.sid || !payload.sub) {
    throw { status: 401, message: "invalid session token" };
  }
  const iss = String(payload.iss || "").replace(/\/$/, "");
  if (!allowedIssuers(env).includes(iss)) {
    throw { status: 401, message: "invalid session token issuer" };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp < nowSec - 60) {
    throw { status: 401, message: "session token expired" };
  }
  if (typeof payload.nbf === "number" && payload.nbf > nowSec + 60) {
    throw { status: 401, message: "session token not yet valid" };
  }
  const jwksUrl = (env && env.CLERK_JWKS_URL) || iss + "/.well-known/jwks.json";
  let keys = await fetchJwks(jwksUrl);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) { // rotation: refetch once, bypassing cache
    jwksCache.delete(jwksUrl);
    keys = await fetchJwks(jwksUrl);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) throw { status: 401, message: "unknown signing key" };
  let ok = false;
  try {
    const key = await crypto.subtle.importKey("jwk", jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key,
      b64urlToBytes(parts[2]),
      new TextEncoder().encode(parts[0] + "." + parts[1]));
  } catch (e) { ok = false; }
  if (!ok) throw { status: 401, message: "invalid session token signature" };
  return payload;
}

export async function verifyClerkSession(env, token) {
  if (!env.CLERK_SECRET_KEY) {
    throw { status: 503, message: "Clerk secret key not configured (CLERK_SECRET_KEY) — see docs/clerk-auth.md" };
  }
  const payload = await verifyJwtSignature(env, token);
  const sessionRes = await fetch(`https://api.clerk.com/v1/sessions/${payload.sid}`, {
    headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
  });
  if (!sessionRes.ok) throw { status: 401, message: "session not valid" };
  const session = await sessionRes.json();
  if (session.status !== "active" || session.user_id !== payload.sub) {
    throw { status: 401, message: "session not active" };
  }
  let email = null;
  const userRes = await fetch(`https://api.clerk.com/v1/users/${session.user_id}`, {
    headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
  });
  if (userRes.ok) {
    const user = await userRes.json();
    // Only a verified email may claim guest purchases/passes/
    // credits by address: an unverified address added to an
    // account proves nothing. (Missing verification object =
    // older API shape; explicit non-verified is rejected.)
    const usable = (e) => e && e.email_address
      && (!e.verification || e.verification.status === "verified");
    const list = user.email_addresses || [];
    const primary = list.find((e) => e.id === user.primary_email_address_id);
    email = (usable(primary) && primary.email_address)
      || (list.find(usable) || {}).email_address || null;
  }
  return { userId: session.user_id, email };
}

export function bearerToken(request) {
  const h = (request.headers && request.headers.get("Authorization")) || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}
