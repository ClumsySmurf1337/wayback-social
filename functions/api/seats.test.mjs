// Studio seats enforcement tests (pricing.yaml: Studio/Bundle
// 5 seats, other packs 1) for POST/GET /api/link-licence.
// Run: node --test functions/api/seats.test.mjs
// No network, no real Clerk/D1 — in-memory fake D1 below
// pattern-matches the SQL link-licence + its helpers use, and a
// Clerk fetch stub keyed by session id (sess_<userId>) so several
// accounts can link the same key. Throwaway Ed25519 pair from
// stripe-webhook-harness.mjs mints real DP2 keys.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import { mintKey, keyHash } from "../_lib/dp2.js";
import { onRequest as linkLicence } from "./link-licence.js";
import { PRIVATE_PEM, PUBLIC_SPKI_B64 } from "./stripe-webhook-harness.mjs";
import { makeSessionToken } from "./credits-harness.mjs";
import { isJwksUrl, jwksResponse } from "./clerk-jwt-harness.mjs";

const LICENCE_SECRET = "test-licence-secret";

function makeFakeDB() {
  const licences = new Map(); // key_hash -> row
  const users = new Map(); // clerk_user_id -> row
  return {
    licences, users,
    seedLicence(row) {
      licences.set(row.key_hash, { seats: 1, status: "active", tier: "pro", ...row });
    },
    prepare(sql) {
      const s = sql.replace(/\s+/g, " ");
      return {
        bind(...args) {
          return {
            async first() {
              if (s.includes("COUNT(DISTINCT clerk_user_id)")) {
                const [userId, hash] = args;
                const rows = [...users.values()]
                  .filter((u) => u.licence_key_hash === hash);
                return {
                  used: new Set(rows.map((u) => u.clerk_user_id)).size,
                  mine: rows.some((u) => u.clerk_user_id === userId) ? 1 : 0,
                };
              }
              if (s.includes("FROM licences WHERE key_hash")) {
                const r = licences.get(args[0]);
                return r ? { ...r } : null;
              }
              if (s.includes("FROM users")) {
                let rows = [...users.values()];
                if (s.includes("WHERE clerk_user_id")) {
                  rows = rows.filter((u) => u.clerk_user_id === args[0]);
                } else if (s.includes("WHERE email")) {
                  rows = rows.filter((u) => u.email === args[0]);
                } else if (s.includes("WHERE licence_key_hash")) {
                  rows = rows.filter((u) => u.licence_key_hash === args[0]);
                }
                if (s.includes("status = 'suspended'")) {
                  rows = rows.filter((u) => u.status === "suspended");
                }
                return rows[0] ? { ...rows[0] } : null;
              }
              return null;
            },
            async all() { return { results: [] }; },
            async run() {
              if (s.includes("INSERT INTO users")) {
                const [clerk_user_id, email, licence_key_hash, tier,
                  created_at, updated_at] = args;
                const existing = users.get(clerk_user_id);
                if (existing) {
                  Object.assign(existing, { email, licence_key_hash, tier, updated_at });
                } else {
                  users.set(clerk_user_id, {
                    clerk_user_id, email, licence_key_hash, tier,
                    status: "active", created_at, updated_at,
                  });
                }
              }
              if (s.includes("UPDATE users SET licence_key_hash = NULL")) {
                const u = users.get(args[1]);
                if (u) Object.assign(u, { licence_key_hash: null, tier: "free", updated_at: args[0] });
              }
              return { success: true, meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };
}

function installClerkStub() {
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (isJwksUrl(u)) return jwksResponse();
    const sess = u.match(/\/v1\/sessions\/sess_(.+)$/);
    if (sess) {
      return { ok: true, json: async () => ({ status: "active", user_id: sess[1] }) };
    }
    const user = u.match(/\/v1\/users\/(.+)$/);
    if (user) {
      return {
        ok: true,
        json: async () => ({
          email_addresses: [{ id: "em_1", email_address: user[1] + "@example.com" }],
          primary_email_address_id: "em_1",
        }),
      };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
}

function env(db) {
  return {
    DB: db,
    CLERK_SECRET_KEY: "sk_test_clerk_dummy",
    LICENCE_SECRET,
    LICENCE_ED25519_PUBLIC_KEY: PUBLIC_SPKI_B64,
  };
}

async function link(db, userId, key) {
  const res = await linkLicence({
    request: new Request("https://example.com/api/link-licence", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + makeSessionToken({ sid: "sess_" + userId, sub: userId }),
        "content-type": "application/json",
      },
      body: JSON.stringify({ licence_key: key }),
    }),
    env: env(db),
  });
  return { status: res.status, body: await res.json() };
}

async function get(db, userId) {
  const res = await linkLicence({
    request: new Request("https://example.com/api/link-licence", {
      headers: {
        Authorization: "Bearer " + makeSessionToken({ sid: "sess_" + userId, sub: userId }),
      },
    }),
    env: env(db),
  });
  return { status: res.status, body: await res.json() };
}

function dp1Key(tier) {
  const random = "AAAAAAAAAAAAAAAA";
  const sig = crypto.createHmac("sha256", LICENCE_SECRET)
    .update(`DP1:${tier.toUpperCase()}:${random}`).digest("hex").slice(0, 8);
  return `DP1-${tier.toUpperCase()}-${random}-${sig}`;
}

test("studio key: 5 accounts link, 6th refused, re-link always allowed", async () => {
  installClerkStub();
  const db = makeFakeDB();
  const key = mintKey("studio", PRIVATE_PEM);
  db.seedLicence({ key_hash: await keyHash(key), tier: "studio", seats: 5 });
  for (let i = 1; i <= 5; i++) {
    const r = await link(db, "user_" + i, key);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body.seats, { used: i, included: 5 });
  }
  const sixth = await link(db, "user_6", key);
  assert.equal(sixth.status, 403);
  assert.match(sixth.body.error, /all 5 seats on this Studio licence are in use/);
  assert.deepEqual(sixth.body.seats, { used: 5, included: 5 });
  // An account already holding a seat can re-link (upsert).
  const again = await link(db, "user_3", key);
  assert.equal(again.status, 200);
  assert.deepEqual(again.body.seats, { used: 5, included: 5 });
  // GET reports the seat count.
  const g = await get(db, "user_1");
  assert.equal(g.status, 200);
  assert.deepEqual(g.body.seats, { used: 5, included: 5 });
});

test("pro key: 1 seat — second account refused with honest error", async () => {
  installClerkStub();
  const db = makeFakeDB();
  const key = mintKey("pro", PRIVATE_PEM);
  db.seedLicence({ key_hash: await keyHash(key), tier: "pro", seats: 1 });
  assert.equal((await link(db, "user_a", key)).status, 200);
  const second = await link(db, "user_b", key);
  assert.equal(second.status, 403);
  assert.match(second.body.error, /seat on this Pro licence is already in use/);
  assert.equal((await link(db, "user_a", key)).status, 200);
});

test("licences row seats column wins over tier default", async () => {
  installClerkStub();
  const db = makeFakeDB();
  const key = mintKey("pro", PRIVATE_PEM);
  db.seedLicence({ key_hash: await keyHash(key), tier: "pro", seats: 2 });
  assert.equal((await link(db, "user_a", key)).status, 200);
  assert.equal((await link(db, "user_b", key)).status, 200);
  assert.equal((await link(db, "user_c", key)).status, 403);
});

test("DP2 studio key with no licences row falls back to 5 seats", async () => {
  installClerkStub();
  const db = makeFakeDB();
  const key = mintKey("studio", PRIVATE_PEM);
  for (let i = 1; i <= 5; i++) {
    assert.equal((await link(db, "user_" + i, key)).status, 200);
  }
  assert.equal((await link(db, "user_6", key)).status, 403);
});

test("DP1 demo key is always 1 seat, even claiming studio", async () => {
  installClerkStub();
  const db = makeFakeDB();
  const key = dp1Key("studio");
  const first = await link(db, "user_a", key);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.deepEqual(first.body.seats, { used: 1, included: 1 });
  assert.equal((await link(db, "user_b", key)).status, 403);
  assert.equal((await link(db, "user_a", key)).status, 200);
});

test("unlink frees the seat; idempotent; POST action form works", async () => {
  installClerkStub();
  const db = makeFakeDB();
  const key = mintKey("pro", PRIVATE_PEM);
  db.seedLicence({ key_hash: await keyHash(key), tier: "pro", seats: 1 });
  assert.equal((await link(db, "user_a", key)).status, 200);
  assert.equal((await link(db, "user_b", key)).status, 403);
  const del = await linkLicence({
    request: new Request("https://example.com/api/link-licence", {
      method: "DELETE",
      headers: { Authorization: "Bearer " + makeSessionToken({ sid: "sess_user_a", sub: "user_a" }) },
    }),
    env: env(db),
  });
  const delBody = await del.json();
  assert.equal(del.status, 200, JSON.stringify(delBody));
  assert.equal(delBody.linked, false);
  assert.equal(delBody.unlinked_tier, "pro");
  // Seat freed: user_b can now link.
  assert.equal((await link(db, "user_b", key)).status, 200);
  // Unlinking again is a no-op success (POST {action:"unlink"}).
  const again = await linkLicence({
    request: new Request("https://example.com/api/link-licence", {
      method: "POST",
      headers: { Authorization: "Bearer " + makeSessionToken({ sid: "sess_user_a", sub: "user_a" }),
        "content-type": "application/json" },
      body: JSON.stringify({ action: "unlink" }),
    }),
    env: env(db),
  });
  const againBody = await again.json();
  assert.equal(again.status, 200);
  assert.equal(againBody.already_unlinked, true);
});
