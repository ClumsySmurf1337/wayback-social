// Shared Clerk session verification for Pages Functions — the one
// place that knows how a session token proves itself, so
// link-licence, credits-balance and any future account endpoint
// never drift apart.
//
// AUTH: the session token is a Clerk JWT. It is verified by asking
// Clerk's Backend API about the session id in the token
// (GET https://api.clerk.com/v1/sessions/:id, CLERK_SECRET_KEY) —
// no JWT library needed in a no-build-step Function. If the secret
// key is not set, the caller gets a 503-style throw (auth not
// configured). Extracted from functions/api/link-licence.js
// (same calls, same checks); link-licence.js keeps its own copy
// for now — no refactor in the merge window.
//
// verifyClerkSession(env, token) returns {userId, email} or throws
// {status, message} (401 invalid / not active, 503 not configured).
// bearerToken(request) pulls the "Bearer <token>" header or null.
function base64UrlDecode(str) {
  let s = str.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return atob(s);
}

function decodeJwtPayload(token) {
  const parts = (token || "").split(".");
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(base64UrlDecode(parts[1]));
  } catch (e) {
    return null;
  }
}

export async function verifyClerkSession(env, token) {
  if (!env.CLERK_SECRET_KEY) {
    throw { status: 503, message: "Clerk secret key not configured (CLERK_SECRET_KEY) — see docs/clerk-auth.md" };
  }
  const payload = decodeJwtPayload(token);
  if (!payload || !payload.sid || !payload.sub) {
    throw { status: 401, message: "invalid session token" };
  }
  // JWT lifetime: Clerk session tokens live ~60s and the client
  // fetches a fresh one per call (getToken). Without this check a
  // captured token replayed for as long as the Clerk session stayed
  // "active" (days) — the sid lookup alone does not expire it.
  // 60s skew for clock drift. Tokens without exp (test fixtures)
  // still rely on the sid lookup below.
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp === "number" && payload.exp < nowSec - 60) {
    throw { status: 401, message: "session token expired" };
  }
  if (typeof payload.nbf === "number" && payload.nbf > nowSec + 60) {
    throw { status: 401, message: "session token not yet valid" };
  }
  const sessionRes = await fetch(`https://api.clerk.com/v1/sessions/${payload.sid}`, {
    headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
  });
  if (!sessionRes.ok) {
    throw { status: 401, message: "session not valid" };
  }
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
    const primary = (user.email_addresses || []).find((e) => e.id === user.primary_email_address_id);
    email = (primary && primary.email_address) ||
      (user.email_addresses && user.email_addresses[0] && user.email_addresses[0].email_address) || null;
  }
  return { userId: session.user_id, email };
}

export function bearerToken(request) {
  const h = (request.headers && request.headers.get("Authorization")) || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}
