// GET /api/credits/balance tests (issue #32).
// Run: node --test functions/api/credits-balance.test.mjs
// No network, no real Clerk/D1 — the stub D1 lives in
// stripe-webhook-harness.mjs, the Clerk stub in credits-harness.mjs.
import test from "node:test";
import assert from "node:assert/strict";

import { mintKey, keyHash } from "../_lib/dp2.js";
import { insertCredit } from "../_lib/credits.js";
import {
  PRIVATE_PEM, PUBLIC_SPKI_B64, makeStubDB, seedLicence, seedUser,
} from "./stripe-webhook-harness.mjs";
import {
  installClerkFetchStub, makeSessionToken, makeCreditsEnv, getBalance,
} from "./credits-harness.mjs";

async function setup({ tier = "pro", balanceRows = [], user = null } = {}) {
  const db = makeStubDB();
  const fetchCalls = [];
  installClerkFetchStub(fetchCalls);
  const key = mintKey(tier, PRIVATE_PEM);
  const hash = await keyHash(key);
  seedLicence(db, { keyHash: hash, tier, email: "buyer@example.com" });
  if (user) seedUser(db, { ...user, keyHash });
  for (const row of balanceRows) {
    await insertCredit(db, { email: "buyer@example.com", ...row });
  }
  const env = makeCreditsEnv(db, { publicKey: PUBLIC_SPKI_B64 });
  return { db, fetchCalls, env, key, hash };
}

test("key-based balance: returns the D1 sum for the key's account", async () => {
  const { env, key } = await setup({
    balanceRows: [
      { delta: 500, kind: "topup", ref: "cs_topup_1" },
      { delta: -120, kind: "spend", ref: "run-1" },
    ],
  });
  const res = await getBalance(env, { key });
  assert.equal(res.status, 200);
  assert.equal(res.body.balance, 380);
  assert.equal(res.body.email, "buyer@example.com");
  assert.equal(res.body.tier, "pro");
  assert.equal(res.body.source, "server");
  assert.equal(res.body.expires, "never");
});

test("key-based balance: unlinked key still reads its email-owned rows", async () => {
  const { env, key } = await setup({
    balanceRows: [{ delta: 500, kind: "topup", ref: "cs_topup_2" }],
  });
  const res = await getBalance(env, { key });
  assert.equal(res.status, 200);
  assert.equal(res.body.balance, 500);
  assert.equal(res.body.linked, false);
});

test("key-based balance: no D1 row is 404, bad key is 400, no DB is 503, no auth is 401", async () => {
  const { db, env } = await setup({ balanceRows: [] });
  const key = mintKey("pro", PRIVATE_PEM);
  const noRow = await getBalance(env, { key });
  assert.equal(noRow.status, 404);
  const bad = await getBalance(env, { key: "DP2-PRO-NOTREAL-aaaa" });
  assert.equal(bad.status, 400);
  const noDb = await getBalance({ ...env, DB: null }, { key });
  assert.equal(noDb.status, 503);
  const noAuth = await getBalance(env, {});
  assert.equal(noAuth.status, 401);
});

test("session balance: claims guest rows and repairs a drifted metadata mirror", async () => {
  const { db, fetchCalls, env } = await setup({
    balanceRows: [{ delta: 500, kind: "topup", ref: "cs_topup_3" }],
  });
  // The Clerk stub reports metadata_balance 0; D1 says 500.
  const token = makeSessionToken({ sub: "user_test123" });
  const res = await getBalance(env, { token });
  assert.equal(res.status, 200);
  assert.equal(res.body.balance, 500);
  assert.equal(res.body.claimed_rows, 1, "the guest row is claimed on sign-in");
  assert.equal(res.body.metadata_balance, 0);
  assert.equal(res.body.metadata_in_sync, true, "repair brings the mirror to the D1 value");
  assert.equal(db.credits[0].clerk_user_id, "user_test123");
  const patch = fetchCalls.find((c) => c.url.includes("/v1/users/user_test123/metadata"));
  assert.ok(patch, "the drifted mirror is repaired via PATCH /metadata");
  const patched = JSON.parse(patch.body);
  assert.equal(patched.public_metadata.credits_balance, 500);
});

test("session balance: in-sync mirror is not rewritten", async () => {
  const db = makeStubDB();
  const fetchCalls = [];
  installClerkFetchStub(fetchCalls, { metadataBalance: 500 });
  const env = makeCreditsEnv(db, { publicKey: PUBLIC_SPKI_B64 });
  await insertCredit(db, {
    clerkUserId: "user_test123", email: "buyer@example.com",
    delta: 500, kind: "topup", ref: "cs_topup_4",
  });
  const res = await getBalance(env, { token: makeSessionToken({ sub: "user_test123" }) });
  assert.equal(res.status, 200);
  assert.equal(res.body.balance, 500);
  assert.equal(res.body.metadata_in_sync, true);
  assert.equal(
    fetchCalls.filter((c) => c.method === "PATCH").length, 0,
    "no metadata write when D1 and the mirror agree",
  );
});

test("session balance: /metadata 404 falls back to the legacy user PATCH", async () => {
  const db = makeStubDB();
  const fetchCalls = [];
  installClerkFetchStub(fetchCalls, { metadata404: true });
  const env = makeCreditsEnv(db, { publicKey: PUBLIC_SPKI_B64 });
  await insertCredit(db, {
    clerkUserId: "user_test123", email: "buyer@example.com",
    delta: 500, kind: "topup", ref: "cs_topup_5",
  });
  const res = await getBalance(env, { token: makeSessionToken({ sub: "user_test123" }) });
  assert.equal(res.status, 200);
  assert.equal(res.body.metadata_in_sync, true);
  const legacy = fetchCalls.find(
    (c) => c.method === "PATCH" && c.url === "https://api.clerk.com/v1/users/user_test123",
  );
  assert.ok(legacy, "legacy PATCH /v1/users/{id} is used when /metadata 404s");
  assert.equal(JSON.parse(legacy.body).public_metadata.credits_balance, 500);
});
