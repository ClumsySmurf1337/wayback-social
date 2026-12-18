// POST /api/packs-delete {sha256, key?} — delete own cloud pack
// (#125). Auth: Clerk Bearer (account-first) or DP2 key in body,
// same owner resolution as packs-download. Ownership is the
// pack_uploads ledger row; the object key is read from D1, never
// client-supplied. Deletes the R2 object first, then the ledger
// row: if storage is unconfigured/failing the row stays (503) so
// the pack is never listed-but-gone or gone-but-listed silently.
// Unknown/other-owner sha256: 404 (existence not leaked).
// Retention lifecycle (packs/free 30d, packs/paid 365d) is the
// backstop in wrangler.toml; this endpoint is the immediate,
// user-driven delete the privacy page promises.
import { checkRateLimit } from "../_lib/rate-limit.js";
import { resolvePackOwner } from "../_lib/pack-auth.js";
import { ensurePackTable } from "./packs-upload.js";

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
  const owner = await resolvePackOwner(env, request, body?.key);
  if (owner.error) return json(owner, owner.status);
  const sha256 = typeof body?.sha256 === "string"
    ? body.sha256.trim().toLowerCase() : "";
  if (!/^[0-9a-f]{64}$/.test(sha256)) {
    return json({ error: "sha256 must be 64 lowercase hex chars" }, 400);
  }
  if (!env.DB) return json({ error: "pack storage not configured — delete unavailable" }, 503);
  await ensurePackTable(env.DB);
  const pack = await env.DB.prepare(
    "SELECT object_key FROM pack_uploads WHERE key_hash = ? AND sha256 = ?")
    .bind(owner.hash, sha256).first();
  if (!pack) return json({ error: "no pack with that sha256 for this account" }, 404);
  if (!env.PACKS) return json({ error: "pack storage not configured — delete unavailable" }, 503);
  try { await env.PACKS.delete(pack.object_key); } catch {
    return json({ error: "pack storage delete failed — try again" }, 503);
  }
  await env.DB.prepare(
    "DELETE FROM pack_uploads WHERE key_hash = ? AND sha256 = ?")
    .bind(owner.hash, sha256).run();
  return json({ ok: true, deleted: sha256 });
}
