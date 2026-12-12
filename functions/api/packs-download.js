// POST /api/packs-download {sha256, key?} — presigned R2 GET for a
// pack. Auth: Clerk Bearer (account-first) or DP2 key in body.
// pack this licence previously uploaded (pack_uploads ledger,
// migration 0011). Ownership is the ledger row: the object key is
// read from D1, never supplied by the client, so one licence cannot
// presign another licence's pack. 15-minute URL, same TTL as upload.
// Suspended/revoked licences refused like packs-upload.
import { checkRateLimit } from "../_lib/rate-limit.js";
import { resolvePackOwner } from "../_lib/pack-auth.js";
import { presignPut, ensurePackTable, URL_TTL_SECONDS } from "./packs-upload.js";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json" } });
}

export async function onRequest(context) {
  const { request, env } = context;
  const limited = await checkRateLimit(env, request,
    { tier: "free", source: "anonymous" }, undefined, "auth");
  if (limited) return json({ error: limited.body.error }, 429);
  if (request.method !== "POST") return json({ error: "POST only" }, 405);
  let body;
  try { body = await request.json(); } catch {
    return json({ error: "invalid JSON" }, 400);
  }
  const sha256 = typeof body?.sha256 === "string"
    ? body.sha256.trim().toLowerCase() : "";
  if (!/^[0-9a-f]{64}$/.test(sha256)) {
    return json({ error: "sha256 must be 64 lowercase hex chars" }, 400);
  }
  const owner = await resolvePackOwner(env, request, body?.key);
  if (owner.error) return json(owner, owner.status);
  const hash = owner.hash;
  await ensurePackTable(env.DB);
  const pack = await env.DB.prepare(
    "SELECT object_key, size, created_at FROM pack_uploads WHERE key_hash = ? AND sha256 = ?")
    .bind(hash, sha256).first();
  if (!pack) return json({ error: "no pack with that sha256 for this licence" }, 404);
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    return json({ error: "R2 not configured — download unavailable" }, 503);
  }
  const bucket = env.PACKS_BUCKET || "deletedproof-packs";
  const downloadUrl = await presignPut({
    accountId: R2_ACCOUNT_ID, accessKey: R2_ACCESS_KEY_ID,
    secretKey: R2_SECRET_ACCESS_KEY, bucket,
    objectKey: pack.object_key, method: "GET",
  });
  return json({ valid: true, tier: owner.tier, download_url: downloadUrl,
    object_key: pack.object_key, size: pack.size, sha256,
    expires_in: URL_TTL_SECONDS, method: "GET" });
}
