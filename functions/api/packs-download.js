// POST /api/packs-download {sha256, key?} — streams the pack ZIP
// via the PACKS R2 binding directly (no presigned URL, no R2 keys).
// Auth: Clerk Bearer (account-first) or DP2 key in body. Ownership
// is the pack_uploads ledger row: object key read from D1, never
// client-supplied. Suspended/revoked refused (pack-auth.js).
import { checkRateLimit } from "../_lib/rate-limit.js";
import { resolvePackOwner } from "../_lib/pack-auth.js";
import { ensurePackTable } from "./packs-upload.js";
import { packView } from "./packs-list.js";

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
  // Auth first: unauthenticated callers learn nothing about
  // pack existence or request-shape expectations.
  const owner = await resolvePackOwner(env, request, body?.key);
  if (owner.error) return json(owner, owner.status);
  const sha256 = typeof body?.sha256 === "string"
    ? body.sha256.trim().toLowerCase() : "";
  if (!/^[0-9a-f]{64}$/.test(sha256)) {
    return json({ error: "sha256 must be 64 lowercase hex chars" }, 400);
  }
  if (!env.DB) return json({ error: "pack storage not configured — download unavailable" }, 503);
  await ensurePackTable(env.DB);
  const pack = await env.DB.prepare(
    "SELECT object_key, size, tier, created_at FROM pack_uploads WHERE key_hash = ? AND sha256 = ?")
    .bind(owner.hash, sha256).first();
  if (!pack) return json({ error: "no pack with that sha256 for this licence" }, 404);
  if (packView({ ...pack, sha256 }, Math.floor(Date.now() / 1000)).expired) {
    return json({ error: "pack expired — retention period ended" }, 410);
  }
  if (!env.PACKS) return json({ error: "pack storage not configured — download unavailable" }, 503);
  let object;
  try { object = await env.PACKS.get(pack.object_key); } catch {
    return json({ error: "pack storage read failed — try again" }, 503);
  }
  if (!object) return json({ error: "pack file missing or expired" }, 404);
  return new Response(object.body, { headers: {
    "content-type": "application/zip",
    "content-length": String(object.size ?? pack.size),
    "content-disposition": `attachment; filename="evidence-pack-${sha256.slice(0, 8)}.zip"`,
    "cache-control": "private, no-store",
  } });
}
