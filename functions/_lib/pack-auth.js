// Shared pack ownership resolution for packs-list / packs-download.
// Account-first: a Clerk Bearer token resolves to the licence hash
// linked to that account (users.licence_key_hash); a DP2 key in the
// body/header resolves to its own hash (CLI / pre-account buyers).
// Returns {hash, tier, via} or {error, status}. Suspension and
// revoked/refunded licences are refused here so both endpoints
// enforce identically. The raw key is never stored or logged.
import { verifyKey, keyHash } from "./dp2.js";
import { SUSPENDED_ERROR, suspensionForKey } from "./suspension.js";
import { bearerToken, verifyClerkSession } from "./clerk-session.js";

export async function resolvePackOwner(env, request, bodyKey) {
  if (!env.DB) return { error: "pack ledger unavailable", status: 503 };
  let hash = null, tier = null, via = null;
  const key = typeof bodyKey === "string" ? bodyKey.trim()
    : (request.headers.get("x-licence-key") || "").trim();
  if (key) {
    if (!key.startsWith("DP2-")) {
      return { error: "cloud packs need a DP2 purchase key", status: 400, valid: false, tier: null };
    }
    const check = verifyKey(key, env.LICENCE_ED25519_PUBLIC_KEY || "");
    if (!check.valid) return { error: check.reason, status: 400, valid: false, tier: null };
    hash = await keyHash(key); tier = check.tier; via = "key";
  } else if (bearerToken(request)) {
    let session;
    try {
      session = await verifyClerkSession(env, bearerToken(request));
    } catch (e) {
      return { error: e.message || "sign in first", status: e.status || 401 };
    }
    const user = await env.DB.prepare(
      "SELECT tier, licence_key_hash FROM users WHERE clerk_user_id = ?"
    ).bind(session.userId).first();
    if (!user || !user.licence_key_hash) {
      return { error: "no plan linked to this account yet — cloud packs follow your plan",
        status: 404, linked: false };
    }
    hash = user.licence_key_hash; tier = user.tier; via = "account";
  } else {
    return { error: "sign in first — no session token or key sent", status: 401 };
  }
  const row = await env.DB.prepare(
    "SELECT status, email, tier FROM licences WHERE key_hash = ?").bind(hash).first();
  if (row) {
    tier = row.tier || tier;
    if (row.status === "suspended" ||
        (await suspensionForKey(env.DB, hash, row.email)).suspended) {
      return { error: SUSPENDED_ERROR, status: 403, valid: false, tier };
    }
    if (row.status !== "active") {
      return { error: `licence ${row.status}`, status: 403, valid: false, tier, licence_status: row.status };
    }
  }
  return { hash, tier, via };
}
