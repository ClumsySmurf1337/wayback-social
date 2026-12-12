// Run: node --test functions/api/packs-list.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mintKey, keyHash } from "../_lib/dp2.js";
import { onRequest, packView } from "./packs-list.js";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const PRIVATE_PEM = privateKey.export({ type: "pkcs8", format: "pem" });
const PUBLIC_B64 = publicKey.export({ type: "spki", format: "der" }).toString("base64");

function fakeDB(hash) {
  const now = Math.floor(Date.now() / 1000);
  const packs = [
    { key_hash: hash, sha256: "a".repeat(64), object_key: "packs/paid/x/a.zip",
      size: 2048, tier: "studio", created_at: now - 86400 },
    { key_hash: "other", sha256: "b".repeat(64), object_key: "packs/paid/y/b.zip",
      size: 10, tier: "studio", created_at: now },
  ];
  return {
    prepare(sql) {
      const s = sql.replace(/\s+/g, " ");
      return { run: async () => ({ success: true }), bind(...args) { return {
        async first() {
          if (s.includes("FROM licences")) return { status: "active", email: "b@example.com", tier: "studio" };
          if (s.includes("FROM users")) return null;
          return null;
        },
        async all() {
          if (s.includes("FROM pack_uploads")) {
            return { results: packs.filter((p) => p.key_hash === args[0]) };
          }
          return { results: [] };
        },
        async run() { return { success: true, meta: { changes: 1 } }; },
      }; } };
    },
  };
}

async function call(env, headers = {}, method = "GET") {
  const res = await onRequest({
    request: new Request("https://example.com/api/packs-list", { method, headers }),
    env,
  });
  return { status: res.status, body: await res.json() };
}

test("key auth lists only own packs, quota + expiry, no object keys", async () => {
  const key = mintKey("studio", PRIVATE_PEM);
  const env = { DB: fakeDB(await keyHash(key)), LICENCE_ED25519_PUBLIC_KEY: PUBLIC_B64 };
  const r = await call(env, { "x-licence-key": key });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.packs.length, 1);
  assert.equal(r.body.packs[0].sha256, "a".repeat(64));
  assert.equal(r.body.packs[0].expired, false);
  assert.ok(!("object_key" in r.body.packs[0]));
  assert.equal(r.body.quota.included, 100);
  assert.equal(r.body.via, "key");
});

test("no auth 401, POST 405, bad key 400", async () => {
  const env = { DB: fakeDB("x"), LICENCE_ED25519_PUBLIC_KEY: PUBLIC_B64 };
  assert.equal((await call(env)).status, 401);
  assert.equal((await call(env, {}, "POST")).status, 405);
  assert.equal((await call(env, { "x-licence-key": "DP1-STUDIO-x-y" })).status, 400);
});

test("packView retention: free 30d expires, paid 365d", () => {
  const t0 = 1700000000;
  assert.equal(packView({ sha256: "s", size: 1, tier: "free", created_at: t0 }, t0 + 31 * 86400).expired, true);
  assert.equal(packView({ sha256: "s", size: 1, tier: "pro", created_at: t0 }, t0 + 31 * 86400).expired, false);
});
