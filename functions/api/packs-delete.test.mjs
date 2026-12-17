// Run: node --test functions/api/packs-delete.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mintKey, keyHash } from "../_lib/dp2.js";
import { onRequest } from "./packs-delete.js";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const PRIVATE_PEM = privateKey.export({ type: "pkcs8", format: "pem" });
const PUBLIC_B64 = publicKey.export({ type: "spki", format: "der" }).toString("base64");
const SHA = "a".repeat(64);

function fakeEnv(hash, { packsBinding = true } = {}) {
  const deletedObjects = [];
  const rows = [{ key_hash: hash, sha256: SHA, object_key: "packs/paid/x/a.zip" }];
  const db = {
    rows,
    prepare(sql) {
      const s = sql.replace(/\s+/g, " ");
      return { run: async () => ({ success: true }), bind(...args) { return {
        async first() {
          if (s.includes("FROM licences")) return { status: "active", email: "b@example.com", tier: "studio" };
          if (s.includes("FROM pack_uploads")) {
            return rows.find((r) => r.key_hash === args[0] && r.sha256 === args[1]) || null;
          }
          return null;
        },
        async all() { return { results: [] }; },
        async run() {
          if (s.startsWith("DELETE FROM pack_uploads")) {
            const i = rows.findIndex((r) => r.key_hash === args[0] && r.sha256 === args[1]);
            if (i >= 0) rows.splice(i, 1);
          }
          return { success: true, meta: { changes: 1 } };
        },
      }; } };
    },
  };
  return {
    env: { DB: db, LICENCE_ED25519_PUBLIC_KEY: PUBLIC_B64,
      PACKS: packsBinding ? { delete: async (k) => deletedObjects.push(k) } : undefined },
    rows, deletedObjects,
  };
}

async function call(env, body, method = "POST") {
  const res = await onRequest({
    request: new Request("https://example.com/api/packs-delete", {
      method, headers: { "content-type": "application/json" },
      body: method === "POST" ? JSON.stringify(body) : undefined,
    }), env });
  return { status: res.status, body: await res.json() };
}

test("owner deletes own pack: object + ledger row gone", async () => {
  const key = mintKey("studio", PRIVATE_PEM);
  const { env, rows, deletedObjects } = fakeEnv(await keyHash(key));
  const r = await call(env, { key, sha256: SHA });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(deletedObjects, ["packs/paid/x/a.zip"]);
  assert.equal(rows.length, 0);
  // second delete: 404, no existence leak beyond own account
  assert.equal((await call(env, { key, sha256: SHA })).status, 404);
});

test("other owner's pack is 404 and untouched; bad sha 400; GET 405", async () => {
  const key = mintKey("studio", PRIVATE_PEM);
  const { env, rows, deletedObjects } = fakeEnv("someone-else");
  assert.equal((await call(env, { key, sha256: SHA })).status, 404);
  assert.equal(rows.length, 1);
  assert.equal(deletedObjects.length, 0);
  assert.equal((await call(env, { key, sha256: "nope" })).status, 400);
  assert.equal((await call(env, {}, "GET")).status, 405);
});

test("no R2 binding: 503 and ledger row kept", async () => {
  const key = mintKey("studio", PRIVATE_PEM);
  const { env, rows } = fakeEnv(await keyHash(key), { packsBinding: false });
  assert.equal((await call(env, { key, sha256: SHA })).status, 503);
  assert.equal(rows.length, 1);
});
