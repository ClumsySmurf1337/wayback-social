// Evidence-pack upload via the PACKS R2 binding directly — no S3
// presigning, no R2 API keys/secrets needed (binding configured in
// wrangler.toml / Pages: PACKS -> deletedproof-packs, preview ->
// deletedproof-packs-staging).
//
// Flow:
//   1. POST /api/packs-upload {key, size, sha256, name?} — validates
//      DP2 licence + size/sha, claims monthly quota, returns the
//      same-origin upload target + required headers.
//   2. PUT /api/packs-upload — raw ZIP body, headers x-licence-key
//      (re-verified, never stored/logged), x-pack-sha256, x-pack-size,
//      Content-Type: application/zip. Actual bytes verified (length
//      + SHA-256 must match declaration), then env.PACKS.put() to
//      packs/<free|paid>/<keyHash8>/<sha256>.zip. Direct PUT without
//      step 1 also works (quota claimed there).
// Retention: R2 lifecycle (free 30d / paid 365d). Downloads stream
// via the binding too (packs-download.js).
// Auth: DP2 only (DP1 dev/demo rejected); valid signature, no D1
// row -> status "unknown"; suspended/revoked refused. Missing
// PACKS binding -> 503 fail-closed, quota not consumed.
// Limits: 1 byte..10 MB; monthly quota in D1 pack_uploads
// (migration 0011, lazily created); same sha256 re-upload is
// idempotent, no extra quota.
import { verifyKey, keyHash } from "../_lib/dp2.js";
import { SUSPENDED_ERROR, suspensionForKey } from "../_lib/suspension.js";
import { checkRateLimit } from "../_lib/rate-limit.js";
import { resolvePackOwner } from "../_lib/pack-auth.js";

export const MAX_PACK_BYTES = 10 * 1024 * 1024;
export const PACK_QUOTA_MONTHLY = { free: 5, starter: 20, pro: 50, studio: 100 };
const RETENTION_DAYS = { free: 30, starter: 365, pro: 365, studio: 365 };

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json" } });
}
const isHex64 = (s) => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);
const asString = (v) => (typeof v === "string" ? v : "");

export function safeName(name) {
  const base = asString(name).split(/[\\/]/).pop() || "";
  const clean = base.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[.-]+/, "").slice(0, 120);
  if (!clean) return "evidence-pack.zip";
  return clean.endsWith(".zip") ? clean : `${clean}.zip`;
}

async function sha256HexBytes(buf) {
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function ensurePackTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS pack_uploads (
    key_hash TEXT NOT NULL, sha256 TEXT NOT NULL, object_key TEXT NOT NULL,
    size INTEGER NOT NULL, tier TEXT NOT NULL, created_at INTEGER NOT NULL,
    PRIMARY KEY (key_hash, sha256))`).run();
}

export async function claimPackQuota(db, { hash, sha256, objectKey, size, tier, admin }) {
  await ensurePackTable(db);
  const normTier = tier === "bundle" ? "studio" : tier;
  const quota = admin ? null
    : (PACK_QUOTA_MONTHLY[normTier] ?? PACK_QUOTA_MONTHLY.free);
  const now = new Date();
  const monthStart = Math.floor(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) / 1000);
  const countUsed = async () => {
    const countRow = await db.prepare(
      "SELECT COUNT(*) AS n FROM pack_uploads WHERE key_hash = ? AND created_at >= ?")
      .bind(hash, monthStart).first();
    return countRow?.n || 0;
  };
  const existing = await db.prepare(
    "SELECT sha256, object_key FROM pack_uploads WHERE key_hash = ? AND sha256 = ?")
    .bind(hash, sha256).first();
  if (existing) {
    // Same pack again: free, and the stored object_key wins —
    // a tier change (free->paid prefix) must not point the
    // download at a key the re-upload never wrote.
    return { ok: true, used: await countUsed(), quota,
      unlimited: !!admin, duplicate: true,
      object_key: existing.object_key };
  }
  // Atomic claim: the quota count is re-checked inside the
  // INSERT, so concurrent uploads cannot both take the last
  // slot (the old count-then-insert race overshot the quota).
  const ins = await db.prepare(
    `INSERT OR IGNORE INTO pack_uploads
     (key_hash, sha256, object_key, size, tier, created_at)
     SELECT ?, ?, ?, ?, ?, ?
     WHERE ? IS NULL OR (SELECT COUNT(*) FROM pack_uploads
       WHERE key_hash = ? AND created_at >= ?) < ?`)
    .bind(hash, sha256, objectKey, size, normTier,
      Math.floor(Date.now() / 1000), quota, hash, monthStart, quota)
    .run();
  if (!ins.meta || ins.meta.changes === 0) {
    const raced = await db.prepare(
      "SELECT object_key FROM pack_uploads WHERE key_hash = ? AND sha256 = ?")
      .bind(hash, sha256).first();
    if (raced) {
      return { ok: true, used: await countUsed(), quota,
        unlimited: !!admin, duplicate: true,
        object_key: raced.object_key };
    }
    return { ok: false, used: await countUsed(), quota, duplicate: false };
  }
  return { ok: true, used: await countUsed(), quota,
    unlimited: !!admin, duplicate: false, object_key: objectKey };
}

async function verifyLicence(env, key) {
  if (!key) return { response: json({ error: "missing key" }, 400) };
  if (key.startsWith("DP1-")) return { response: json({ valid: false, tier: null,
    reason: "DP1 keys are dev/demo keys — cloud upload needs a DP2 purchase key" }) };
  if (!key.startsWith("DP2-")) return { response: json({ valid: false, tier: null, reason: "unknown key format" }) };
  const check = verifyKey(key, env.LICENCE_ED25519_PUBLIC_KEY || "");
  if (!check.valid) return { response: json({ valid: false, tier: null, reason: check.reason }) };
  const hash = await keyHash(key);
  let status = "unknown";
  let statusRowTier = null;
  if (env.DB) {
    const row = await env.DB.prepare(
      "SELECT status, email, tier FROM licences WHERE key_hash = ?").bind(hash).first();
    if (row) {
      status = row.status;
      statusRowTier = row.tier || null;
      if (row.status === "suspended" ||
          (await suspensionForKey(env.DB, hash, row.email)).suspended) {
        return { response: json({ ok: false, valid: false, tier: check.tier,
          status: "suspended", error: SUSPENDED_ERROR, reason: SUSPENDED_ERROR }, 403) };
      }
      if (row.status !== "active") return { response: json({ valid: false,
        tier: check.tier, status: row.status, reason: `licence ${row.status}` }) };
    }
  }
  const rowTier = env.DB ? statusRowTier : null;
  const tier = rowTier === "bundle" ? "studio"
    : rowTier || (check.tier === "bundle" ? "studio" : check.tier);
  return { tier, status, hash };
}

// Key auth (CLI / licence buyers) or signed-in account auth
// (subscription/pass holders have no key — cloud packs are sold
// with subscriptions). Account owner resolution + suspension /
// revoked checks live in _lib/pack-auth.js, shared with
// list/download so all three agree on the owner hash.
async function verifyAuth(env, request, key) {
  if (key) return verifyLicence(env, key);
  if (!request.headers.get("Authorization")) {
    return { response: json({ error: "missing key" }, 400) };
  }
  const owner = await resolvePackOwner(env, request, null);
  if (owner.error) {
    return { response: json({ ok: false, valid: false,
      tier: owner.tier || null, error: owner.error,
      reason: owner.error,
      ...(owner.linked === false ? { linked: false } : {}) },
      owner.status || 401) };
  }
  return { tier: owner.tier, status: "active", hash: owner.hash, via: owner.via, admin: !!owner.admin };
}

function validateSizeSha(size, sha256) {
  if (!Number.isInteger(size) || size < 1 || size > MAX_PACK_BYTES) {
    return json({ error: `size must be 1..${MAX_PACK_BYTES} bytes`, max_bytes: MAX_PACK_BYTES }, 400);
  }
  if (!isHex64(sha256)) return json({ error: "sha256 must be 64 lowercase hex chars" }, 400);
  return null;
}

async function claimQuota(env, auth, sha256, objectKey, size) {
  if (!env.DB) return { quotaInfo: null };
  try {
    const quotaInfo = await claimPackQuota(env.DB, {
      hash: auth.hash, sha256, objectKey, size, tier: auth.tier, admin: auth.admin });
    if (!quotaInfo.ok) return { response: json({
      error: `monthly pack upload quota used up (${quotaInfo.used}/${quotaInfo.quota} for ${auth.tier})`,
      valid: true, tier: auth.tier, status: auth.status, quota: quotaInfo }, 403) };
    return { quotaInfo };
  } catch {
    return { response: json({ error: "pack quota check failed — upload unavailable",
      valid: true, tier: auth.tier, status: auth.status }, 503) };
  }
}

const objectKeyFor = (tier, hash, sha256) =>
  `packs/${tier === "free" ? "free" : "paid"}/${hash.slice(0, 8)}/${sha256}.zip`;
const noStorage = (auth) => json({ error: "pack storage not configured — upload unavailable",
  valid: true, tier: auth.tier, status: auth.status }, 503);

async function handlePost(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ error: "invalid JSON" }, 400); }
  const size = body?.size;
  const sha256 = asString(body?.sha256).trim().toLowerCase();
  const bad = validateSizeSha(size, sha256);
  if (bad) return bad;
  const auth = await verifyAuth(env, request, asString(body?.key).trim());
  if (auth.response) return auth.response;
  if (!env.PACKS) return noStorage(auth);
  const objectKey = objectKeyFor(auth.tier, auth.hash, sha256);
  const { quotaInfo, response } = await claimQuota(env, auth, sha256, objectKey, size);
  if (response) return response;
  return json({
    valid: true, tier: auth.tier, status: auth.status,
    upload_url: "/api/packs-upload",
    object_key: (quotaInfo && quotaInfo.object_key) || objectKey,
    name: safeName(body?.name), size, sha256,
    content_type: "application/zip",
    retention_days: RETENTION_DAYS[auth.tier] ?? 365,
    method: "PUT", quota: quotaInfo,
    required_headers: { "Content-Type": "application/zip",
      ...(auth.via === "account"
        ? { Authorization: "Bearer <your session token>" }
        : { "x-licence-key": "<your DP2 key>" }),
      "x-pack-sha256": sha256, "x-pack-size": String(size) },
    note: "PUT the ZIP bytes to upload_url with the required headers; "
      + "size and SHA-256 of the bytes must match this declaration.",
  });
}

async function handlePut(request, env) {
  const sha256 = asString(request.headers.get("x-pack-sha256")).trim().toLowerCase();
  const size = Number(request.headers.get("x-pack-size"));
  const bad = validateSizeSha(size, sha256);
  if (bad) return bad;
  const auth = await verifyAuth(env, request,
    asString(request.headers.get("x-licence-key")).trim());
  if (auth.response) return auth.response;
  if (!env.PACKS) return noStorage(auth);
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > size) {
    return json({ error: `size mismatch: declared ${size}, received ${declared}` }, 400);
  }
  const buf = await request.arrayBuffer();
  if (buf.byteLength !== size) {
    return json({ error: `size mismatch: declared ${size}, received ${buf.byteLength}` }, 400);
  }
  if ((await sha256HexBytes(buf)) !== sha256) {
    return json({ error: "sha256 mismatch — bytes do not match the declared hash" }, 400);
  }
  const claimedKey = objectKeyFor(auth.tier, auth.hash, sha256);
  const { quotaInfo, response } = await claimQuota(env, auth, sha256, claimedKey, size);
  if (response) return response;
  const objectKey = (quotaInfo && quotaInfo.object_key) || claimedKey;
  try {
    await env.PACKS.put(objectKey, buf, {
      httpMetadata: { contentType: "application/zip" },
      customMetadata: { sha256, tier: auth.tier } });
  } catch {
    return json({ error: "pack storage write failed — try again",
      valid: true, tier: auth.tier, status: auth.status }, 503);
  }
  return json({ ok: true, valid: true, tier: auth.tier, status: auth.status,
    object_key: objectKey, size, sha256,
    retention_days: RETENTION_DAYS[auth.tier] ?? 365, quota: quotaInfo });
}

export async function onRequest(context) {
  const { request, env } = context;
  const limited = await checkRateLimit(env, request,
    { tier: "free", source: "anonymous" }, undefined, "auth");
  if (limited) return json({ error: limited.body.error }, 429);
  if (request.method === "POST") return handlePost(request, env);
  if (request.method === "PUT") return handlePut(request, env);
  return json({ error: "POST or PUT only" }, 405);
}
