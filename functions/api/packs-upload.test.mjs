/* Node test: packs upload/download via PACKS R2 binding (mock).
 * Run: node functions/api/packs-upload.test.mjs
 * Throwaway Ed25519 keypair; mock D1 + mock R2; no network/secrets. */
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import { mintKey } from "../_lib/dp2.js";
import { onRequest, MAX_PACK_BYTES, claimPackQuota } from "./packs-upload.js";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const PRIVATE_PEM = privateKey.export({ type: "pkcs8", format: "pem" });
const PUBLIC_B64 = publicKey.export({ type: "spki", format: "der" }).toString("base64");
const SHA = "a".repeat(64);
function mockPacks() {
  const objects = new Map();
  return { objects,
    put: async (k, buf, opts) => { objects.set(k, { buf: Buffer.from(buf), opts }); },
    get: async (k) => { const o = objects.get(k); if (!o) return null;
      return { body: o.buf, size: o.buf.length }; } };
}
const BASE_ENV = { LICENCE_ED25519_PUBLIC_KEY: PUBLIC_B64, PACKS: mockPacks() };
function req(method, body, headers = {}, raw = null) {
  return { method, headers: new Headers(headers),
    json: async () => { if (body === undefined) throw new Error("bad json"); return body; },
    arrayBuffer: async () => raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) };
}
async function call(body, env = BASE_ENV, method = "POST") {
  const res = await onRequest({ request: req(method, body), env });
  return { status: res.status, body: JSON.parse(await res.text()) };
}
async function put(key, bytes, env, sha = createHash("sha256").update(bytes).digest("hex")) {
  const res = await onRequest({ env, request: req("PUT", null,
    { "x-licence-key": key, "x-pack-sha256": sha, "x-pack-size": String(bytes.length) }, bytes) });
  return { status: res.status, body: JSON.parse(await res.text()) };
}
function studioKey() { return mintKey("studio", PRIVATE_PEM); }
function freeKey() { return mintKey("free", PRIVATE_PEM); }


test("happy path: studio key gets same-origin PUT target, paid prefix, 365-day retention", async () => {
  const { status, body } = await call({ key: studioKey(), size: 3_000_000, sha256: SHA });
  assert.equal(status, 200);
  assert.equal(body.valid, true);
  assert.equal(body.tier, "studio");
  assert.equal(body.retention_days, 365);
  assert.equal(body.method, "PUT");
  assert.equal(body.content_type, "application/zip");
  assert.match(body.object_key, /^packs\/paid\/[0-9a-f]{8}\/a{64}\.zip$/);
  assert.equal(body.size, 3_000_000);
  assert.equal(body.upload_url, "/api/packs-upload");
  assert.equal(body.required_headers["x-pack-sha256"], SHA);
});



test("free tier goes to packs/free/ with 30-day retention", async () => {
  const { status, body } = await call({ key: freeKey(), size: 1024, sha256: SHA });
  assert.equal(status, 200);
  assert.match(body.object_key, /^packs\/free\//);
  assert.equal(body.retention_days, 30);
});

test("DP1 demo key is rejected for cloud upload", async () => {
  const { status, body } = await call({
    key: "DP1-STUDIO-372HNQ5XFCL23X5T-1817d678", size: 1024, sha256: SHA });
  assert.equal(status, 200);
  assert.equal(body.valid, false);
  assert.match(body.reason, /DP1/);
});

test("tampered DP2 key is rejected", async () => {
  // Tamper in the MIDDLE of the signature, never the last two chars:
  // a DP2 signature is 64 bytes as 86 unpadded base64url chars, and
  // the last 2 chars encode only the final byte — which is 0x00
  // ~1/16 of the time (Ed25519's S scalar is < 2^252), so a
  // last-two-chars tamper decodes byte-identical and the test fails
  // ~6% of runs (CI #55/#56, 2026-11-27). Any of the first 84
  // chars fully determines decoded bytes, so a mid-signature
  // tamper always changes the signature.
  const key = studioKey();
  // Parse the DP2 segments — never lastIndexOf("-"): base64url
  // signatures contain "-" themselves, so a dash near the end put
  // the "mid" tamper back in the padding bits (CI #97, 2026-12-11).
  const parts = key.split("-");
  const sig = parts.slice(3).join("-");
  const mid = 40;
  const badSig = sig.slice(0, mid) + (sig[mid] === "A" ? "B" : "A") + sig.slice(mid + 1);
  const bad = parts.slice(0, 3).join("-") + "-" + badSig;
  const { body } = await call({ key: bad, size: 1024, sha256: SHA });
  assert.equal(body.valid, false);
});

test("unknown key format is rejected", async () => {
  const { body } = await call({ key: "nope", size: 1024, sha256: SHA });
  assert.equal(body.valid, false);
  assert.equal(body.reason, "unknown key format");
});

test("oversize pack is rejected (max 10 MB)", async () => {
  const { status, body } = await call({
    key: studioKey(), size: MAX_PACK_BYTES + 1, sha256: SHA });
  assert.equal(status, 400);
  assert.equal(body.max_bytes, MAX_PACK_BYTES);
});

test("zero/negative/non-integer size is rejected", async () => {
  for (const size of [0, -5, 1.5, "1024", null]) {
    const { status } = await call({ key: studioKey(), size, sha256: SHA });
    assert.equal(status, 400, `size ${JSON.stringify(size)}`);
  }
});

test("bad sha256 is rejected (must be 64 lowercase hex)", async () => {
  for (const sha256 of ["xyz", "a".repeat(63), "a".repeat(65), 123, null]) {
    const { status } = await call({ key: studioKey(), size: 1024, sha256 });
    assert.equal(status, 400, `sha ${JSON.stringify(sha256)}`);
  }
});

test("uppercase sha256 is normalised to lowercase and accepted", async () => {
  const { status, body } = await call({
    key: studioKey(), size: 1024, sha256: "B".repeat(64) });
  assert.equal(status, 200);
  assert.equal(body.sha256, "b".repeat(64));
  assert.ok(body.object_key.endsWith(`${"b".repeat(64)}.zip`));
});

test("missing key / missing JSON / non-POST", async () => {
  const noKey = await call({ size: 1024, sha256: SHA });
  assert.equal(noKey.status, 400);
  const badJson = await onRequest({ request: req("POST", undefined), env: BASE_ENV });
  assert.equal(badJson.status, 400);
  const get = await onRequest({ request: req("GET", {}), env: BASE_ENV });
  assert.equal(get.status, 405);
});

test("missing PACKS binding fails closed 503, no keys needed otherwise", async () => {
  const { PACKS, ...noPacks } = BASE_ENV;
  const { status, body } = await call({ key: studioKey(), size: 1024, sha256: SHA }, noPacks);
  assert.equal(status, 503); assert.equal(body.valid, true);
  assert.match(body.error, /pack storage not configured/);
});
test("PUT stores bytes via binding; sha/size mismatch rejected", async () => {
  const env = { ...BASE_ENV, PACKS: mockPacks() };
  const bytes = Buffer.from("PK\x03\x04 fake zip bytes");
  const ok = await put(studioKey(), bytes, env);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.match(ok.body.object_key, /^packs\/paid\/[0-9a-f]{8}\//);
  assert.deepEqual(env.PACKS.objects.get(ok.body.object_key).buf, bytes);
  const badSha = await put(studioKey(), bytes, env, "b".repeat(64));
  assert.equal(badSha.status, 400); assert.match(badSha.body.error, /sha256 mismatch/);
});

test("name is sanitised, defaults to evidence-pack.zip", async () => {
  const { body } = await call({ key: studioKey(), size: 1024, sha256: SHA });
  assert.equal(body.name, "evidence-pack.zip");
  const named = await call({
    key: studioKey(), size: 1024, sha256: SHA, name: "../../etc/passwd" });
  assert.equal(named.body.name, "passwd.zip");
  assert.ok(!named.body.name.includes("/"));
});

// --- quota + download (migration 0011) ---
import { onRequest as downloadRequest } from "./packs-download.js";
function mockPackDb() {
  const packs = new Map(); const licences = new Map();
  return { packs, licences, prepare(sql) { return { run: async () => ({ meta: { changes: 0 } }), bind(...a) { return {
    first: async () => {
      if (sql.includes("FROM licences")) return licences.get(a[0]) || null;
      if (sql.includes("COUNT(*)")) return { n: [...packs.values()].filter(r => r.key_hash === a[0] && r.created_at >= a[1]).length };
      if (sql.includes("FROM pack_uploads")) return packs.get(a[0] + "|" + a[1]) || null;
      if (sql.includes("FROM users")) return null;
      throw new Error("mock first: " + sql);
    },
    run: async () => {
      if (sql.startsWith("CREATE TABLE")) return { meta: { changes: 0 } };
      if (sql.includes("INSERT OR IGNORE INTO pack_uploads")) {
        const k = a[0] + "|" + a[1];
        if (packs.has(k)) return { meta: { changes: 0 } };
        // Atomic quota guard: bind args 6..9 = quota, hash,
        // monthStart, quota (null quota = admin unlimited).
        if (a.length > 6 && a[6] != null) {
          const used = [...packs.values()]
            .filter(r => r.key_hash === a[7] && r.created_at >= a[8]).length;
          if (used >= a[9]) return { meta: { changes: 0 } };
        }
        packs.set(k, { key_hash: a[0], sha256: a[1], object_key: a[2], size: a[3], tier: a[4], created_at: a[5] });
        return { meta: { changes: 1 } };
      }
      throw new Error("mock run: " + sql);
    } }; } }; } };
}
test("per-licence monthly quota enforced; same pack again is free", async () => {
  const db = mockPackDb(); const env = { ...BASE_ENV, DB: db };
  const key = freeKey(); // free quota 5
  for (let i = 0; i < 5; i++) {
    const r = await call({ key, size: 10, sha256: String(i).repeat(64) }, env);
    assert.equal(r.status, 200, JSON.stringify(r.body));
  }
  const over = await call({ key, size: 10, sha256: "9".repeat(64) }, env);
  assert.equal(over.status, 403); assert.match(over.body.error, /quota/);
  const again = await call({ key, size: 10, sha256: "0".repeat(64) }, env);
  assert.equal(again.status, 200); assert.equal(again.body.quota.duplicate, true);
});
test("download streams own pack via binding only", async () => {
  const db = mockPackDb(); const env = { ...BASE_ENV, DB: db, PACKS: mockPacks() };
  const key = studioKey();
  const bytes = Buffer.from("zip-bytes-for-download");
  const sha = createHash("sha256").update(bytes).digest("hex");
  const up = await put(key, bytes, env, sha);
  assert.equal(up.status, 200, JSON.stringify(up.body));
  const dl = (k, s2) => downloadRequest({ request: req("POST", { key: k, sha256: s2 }), env });
  const ok = await dl(key, sha);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("content-type"), "application/zip");
  assert.deepEqual(Buffer.from(await ok.arrayBuffer()), bytes);
  const other = await dl(studioKey(), sha);
  assert.equal(other.status, 404);
});

test("admin pack quota is unlimited", async () => {
  const db = mockPackDb();
  for (let i = 0; i < 6; i++) {
    const r = await claimPackQuota(db, { hash: "adminhash", sha256: String(i).repeat(64),
      objectKey: "packs/paid/admin/" + i + ".zip", size: 10, tier: "studio", admin: true });
    assert.equal(r.ok, true); assert.equal(r.quota, null); assert.equal(r.unlimited, true);
  }
});
