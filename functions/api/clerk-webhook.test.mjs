// Run: node --test functions/api/clerk-webhook.test.mjs
// Real SQLite (node:sqlite) behind a D1-shaped wrapper, real Svix
// signatures (throwaway secret generated per run).
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { onRequest } from "./clerk-webhook.js";

const SECRET = "whsec_" + randomBytes(24).toString("base64");

function makeDB() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    CREATE TABLE users (
      clerk_user_id TEXT PRIMARY KEY, email TEXT NOT NULL,
      licence_key_hash TEXT, tier TEXT NOT NULL DEFAULT 'free',
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      suspended_at INTEGER, suspension_reason TEXT)`);
  const db = {
    sqlite,
    prepare(sql) {
      return {
        bind: (...args) => ({
          run: async () => {
            const r = sqlite.prepare(sql).run(...args);
            return { success: true, meta: { changes: Number(r.changes) } };
          },
          first: async () => sqlite.prepare(sql).get(...args) ?? null,
        }),
        run: async () => {
          const r = sqlite.prepare(sql).run();
          return { success: true, meta: { changes: Number(r.changes) } };
        },
      };
    },
    user: (id) => sqlite.prepare("SELECT * FROM users WHERE clerk_user_id = ?").get(id),
  };
  return db;
}

function signed(event, { id = "msg_" + randomBytes(6).toString("hex"),
                         ts = Math.floor(Date.now() / 1000), secret = SECRET } = {}) {
  const body = JSON.stringify(event);
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const sig = createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64");
  return new Request("https://example.com/api/clerk-webhook", {
    method: "POST", body,
    headers: { "svix-id": id, "svix-timestamp": String(ts),
               "svix-signature": `v1,${sig}` },
  });
}

const userEvent = (type, over = {}) => ({
  type, object: "event", timestamp: over.timestamp ?? Date.now(),
  data: {
    id: "user_123", created_at: 1700000000000, updated_at: 1700000001000,
    primary_email_address_id: "idn_1",
    email_addresses: [
      { id: "idn_2", email_address: "second@example.com" },
      { id: "idn_1", email_address: "primary@example.com" },
    ],
    ...over.data,
  },
});

async function call(env, request) {
  const res = await onRequest({ request, env });
  return { status: res.status, body: await res.json() };
}

test("503 fail-closed when secret unset; 405 non-POST", async () => {
  const db = makeDB();
  const r = await call({ DB: db }, signed(userEvent("user.created")));
  assert.equal(r.status, 503);
  assert.equal(db.user("user_123"), undefined);
  const get = await call({ DB: db, CLERK_WEBHOOK_SECRET: SECRET },
    new Request("https://example.com/api/clerk-webhook"));
  assert.equal(get.status, 405);
});

test("bad signature and stale timestamp are 401, nothing stored", async () => {
  const db = makeDB();
  const env = { DB: db, CLERK_WEBHOOK_SECRET: SECRET };
  const bad = await call(env, signed(userEvent("user.created"),
    { secret: "whsec_" + randomBytes(24).toString("base64") }));
  assert.equal(bad.status, 401);
  const stale = await call(env, signed(userEvent("user.created"),
    { ts: Math.floor(Date.now() / 1000) - 3600 }));
  assert.equal(stale.status, 401);
  assert.equal(db.user("user_123"), undefined);
});

test("user.created upserts primary email; duplicate svix-id is a no-op", async () => {
  const db = makeDB();
  const env = { DB: db, CLERK_WEBHOOK_SECRET: SECRET };
  const req = () => signed(userEvent("user.created"), { id: "msg_dup" });
  const first = await call(env, req());
  assert.deepEqual([first.status, first.body.applied], [200, true]);
  assert.equal(db.user("user_123").email, "primary@example.com");
  assert.equal(db.user("user_123").tier, "free");
  const again = await call(env, req());
  assert.equal(again.body.duplicate, true);
});

test("user.updated changes email but never tier/licence/suspension", async () => {
  const db = makeDB();
  const env = { DB: db, CLERK_WEBHOOK_SECRET: SECRET };
  await call(env, signed(userEvent("user.created")));
  db.sqlite.prepare(
    "UPDATE users SET tier='pro', licence_key_hash='h', status='suspended' WHERE clerk_user_id='user_123'").run();
  const upd = userEvent("user.updated", { data: {
    updated_at: 1700000002000, primary_email_address_id: "idn_9",
    email_addresses: [{ id: "idn_9", email_address: "new@example.com" }],
  } });
  const r = await call(env, signed(upd));
  assert.equal(r.body.applied, true);
  const row = db.user("user_123");
  assert.equal(row.email, "new@example.com");
  assert.deepEqual([row.tier, row.licence_key_hash, row.status],
    ["pro", "h", "suspended"]);
});

test("out-of-order: stale update and late create cannot undo deletion", async () => {
  const db = makeDB();
  const env = { DB: db, CLERK_WEBHOOK_SECRET: SECRET };
  await call(env, signed(userEvent("user.created")));
  const del = await call(env, signed(
    { type: "user.deleted", object: "event", timestamp: 1700000010000,
      data: { id: "user_123", deleted: true } }));
  assert.equal(del.body.applied, true);
  assert.ok(db.user("user_123").deleted_at > 0);
  // Older updated_at arriving after the deletion: stale, no resurrect.
  const late = await call(env, signed(userEvent("user.updated")));
  assert.deepEqual([late.body.applied, late.body.stale], [false, true]);
  assert.ok(db.user("user_123").deleted_at > 0);
  // Newer create (recreated account) clears the marker.
  const reborn = await call(env, signed(userEvent("user.created",
    { data: { updated_at: 1700000020000 } })));
  assert.equal(reborn.body.applied, true);
  assert.equal(db.user("user_123").deleted_at, null);
});

test("user.deleted for unknown user writes tombstone; unknown type ignored", async () => {
  const db = makeDB();
  const env = { DB: db, CLERK_WEBHOOK_SECRET: SECRET };
  const r = await call(env, signed(
    { type: "user.deleted", object: "event", timestamp: Date.now(),
      data: { id: "user_ghost", deleted: true } }));
  assert.equal(r.body.applied, true);
  assert.ok(db.user("user_ghost").deleted_at > 0);
  const ignored = await call(env, signed(
    { type: "session.created", object: "event", timestamp: Date.now(), data: { id: "sess_1" } }));
  assert.deepEqual([ignored.status, ignored.body.ignored], [200, "session.created"]);
});
