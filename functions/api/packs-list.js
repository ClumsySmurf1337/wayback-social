// GET /api/packs-list — cloud evidence packs for the dashboard.
// Auth: Clerk Bearer (account-first) or x-licence-key DP2 header.
// Lists the pack_uploads ledger rows for the resolved licence:
// sha256, size, tier, uploaded_at, expires_at (retention estimate:
// free 30d / paid 365d, matching the R2 lifecycle prefixes), plus
// this month's upload quota usage. Object keys are NOT returned —
// downloads go through POST /api/packs-download {sha256}, which
// reads the object key from D1 (ownership never client-supplied).
import { checkRateLimit } from "../_lib/rate-limit.js";
import { resolvePackOwner } from "../_lib/pack-auth.js";
import { ensurePackTable, PACK_QUOTA_MONTHLY } from "./packs-upload.js";

const RETENTION_DAYS = { free: 30, starter: 365, pro: 365, studio: 365 };

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json" } });
}

export function packView(row, nowSec) {
  const days = RETENTION_DAYS[row.tier] ?? 365;
  const expiresAt = row.created_at + days * 86400;
  return {
    sha256: row.sha256, size: row.size, tier: row.tier,
    uploaded_at: row.created_at, expires_at: expiresAt,
    expired: expiresAt <= nowSec,
  };
}

export async function onRequest(context) {
  const { request, env } = context;
  const limited = await checkRateLimit(env, request,
    { tier: "free", source: "anonymous" }, undefined, "auth");
  if (limited) return json({ error: limited.body.error }, 429);
  if (request.method !== "GET") return json({ error: "GET only" }, 405);
  const owner = await resolvePackOwner(env, request, null);
  if (owner.error) return json(owner, owner.status);
  if (!env.DB) return json({ error: "pack storage unavailable" }, 503);
  try {
    return await listPacks(env, owner);
  } catch {
    return json({ error: "pack list unavailable" }, 503);
  }
}

async function listPacks(env, owner) {
  await ensurePackTable(env.DB);
  const rows = await env.DB.prepare(
    `SELECT sha256, size, tier, created_at FROM pack_uploads
     WHERE key_hash = ? ORDER BY created_at DESC LIMIT 200`
  ).bind(owner.hash).all();
  const now = new Date();
  const monthStart = Math.floor(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) / 1000);
  const all = (rows?.results || []).map((r) => packView(r, Math.floor(Date.now() / 1000)));
  const usedThisMonth = all.filter((p) => p.uploaded_at >= monthStart).length;
  // #125: expired packs are not listed as downloadable — the R2
  // lifecycle removes the object; the count is reported honestly.
  const packs = all.filter((p) => !p.expired);
  return json({
    ok: true, tier: owner.tier, via: owner.via, packs,
    expired_count: all.length - packs.length,
    quota: { used: usedThisMonth,
             included: owner.admin ? null
               : (PACK_QUOTA_MONTHLY[owner.tier] ?? PACK_QUOTA_MONTHLY.free),
             unlimited: !!owner.admin },
  });
}
