// POST /api/credits/spend tests (issue #32).
// Run: node --test functions/api/credits-spend.test.mjs
// No network, no real Clerk/D1 — stubs live in
// stripe-webhook-harness.mjs + credits-harness.mjs.
//
// Spend rule (functions/_lib/credits.js spendableDebit): only the
// excess over the tier's included fetch_text cap costs credits
// (free 5, starter 100, pro 1000, studio 10000); a spend never
// takes the balance below zero — a shortfall is clamped and
// reported, not refused.
import test from "node:test";
import assert from "node:assert/strict";

import { mintKey, keyHash } from "../_lib/dp2.js";
import { insertCredit } from "../_lib/credits.js";
import {
  PRIVATE_PEM, PUBLIC_SPKI_B64, makeStubDB, seedLicence, seedUser,
} from "./stripe-webhook-harness.mjs";
import {
  installClerkFetchStub, makeCreditsEnv, postSpend,
} from "./credits-harness.mjs";

async function setup({ tier = "pro", balance = 0, status = "active" } = {}) {
  const db = makeStubDB();
  const fetchCalls = [];
  installClerkFetchStub(fetchCalls);
  const key = mintKey(tier, PRIVATE_PEM);
  const hash = await keyHash(key);
  seedLicence(db, { keyHash: hash, tier, email: "buyer@example.com", status });
  // Link the key to a Clerk account so the metadata mirror sync
  // has a user id to write to (an unlinked key spends fine, but
  // there is no Clerk user to mirror to).
  seedUser(db, { clerkUserId: "user_test123", email: "buyer@example.com", keyHash: hash });
  if (balance > 0) {
    await insertCredit(db, {
      email: "buyer@example.com", delta: balance, kind: "topup", ref: "cs_seed",
    });
  }
  const env = makeCreditsEnv(db, { publicKey: PUBLIC_SPKI_B64 });
  return { db, fetchCalls, env, key };
}

test("spend inside the included cap debits nothing and writes no row", async () => {
  const { db, fetchCalls, env, key } = await setup({ tier: "pro", balance: 500 });
  const res = await postSpend(env, { key, fetched: 800, idempotency_key: "run-a" });
  assert.equal(res.status, 200);
  assert.equal(res.body.debited, 0);
  assert.equal(res.body.balance, 500);
  assert.equal(res.body.included, 1000);
  assert.equal(db.credits.length, 1, "only the seed row exists");
  assert.equal(fetchCalls.filter((c) => c.method === "PATCH").length, 0);
});

test("spend past the cap debits the excess and syncs the metadata mirror", async () => {
  const { db, fetchCalls, env, key } = await setup({ tier: "pro", balance: 500 });
  const res = await postSpend(env, { key, fetched: 1200, idempotency_key: "run-b" });
  assert.equal(res.status, 200);
  assert.equal(res.body.debited, 200);
  assert.equal(res.body.balance, 300);
  assert.equal(res.body.shortfall, 0);
  assert.equal(db.credits.length, 2);
  assert.equal(db.credits[1].kind, "spend");
  assert.equal(db.credits[1].delta, -200);
  const patch = fetchCalls.find((c) => c.url.includes("/metadata"));
  assert.ok(patch, "metadata mirror updated after a debit");
  assert.equal(JSON.parse(patch.body).public_metadata.credits_balance, 300);
});

test("spend with too few credits clamps the debit and reports the shortfall", async () => {
  const { db, env, key } = await setup({ tier: "starter", balance: 50 });
  const res = await postSpend(env, { key, fetched: 400, idempotency_key: "run-c" });
  assert.equal(res.status, 200);
  assert.equal(res.body.excess, 300, "400 fetched - 100 included");
  assert.equal(res.body.debited, 50, "clamped at the balance");
  assert.equal(res.body.shortfall, 250);
  assert.equal(res.body.balance, 0);
  assert.equal(db.credits.length, 2);
});

test("duplicate idempotency key never debits twice", async () => {
  const { db, env, key } = await setup({ tier: "pro", balance: 500 });
  const first = await postSpend(env, { key, fetched: 1200, idempotency_key: "run-d" });
  assert.equal(first.body.debited, 200);
  const again = await postSpend(env, { key, fetched: 1200, idempotency_key: "run-d" });
  assert.equal(again.status, 200);
  assert.equal(again.body.duplicate, true);
  assert.equal(again.body.debited, 0);
  assert.equal(again.body.balance, 300);
  assert.equal(db.credits.length, 2, "no second spend row");
});

test("spend errors: no DB 503, bad key 400, missing idempotency key 400, revoked licence 403", async () => {
  const { db, env, key } = await setup({ tier: "pro", balance: 500 });
  const noDb = await postSpend({ ...env, DB: null }, { key, fetched: 1200, idempotency_key: "run-e" });
  assert.equal(noDb.status, 503);
  const bad = await postSpend(env, { key: "garbage", fetched: 1200, idempotency_key: "run-f" });
  assert.equal(bad.status, 400);
  const noIdem = await postSpend(env, { key, fetched: 1200 });
  assert.equal(noIdem.status, 400);
  const revoked = await setup({ tier: "pro", balance: 500, status: "revoked" });
  const rev = await postSpend(revoked.env, { key: revoked.key, fetched: 1200, idempotency_key: "run-g" });
  assert.equal(rev.status, 403);
  assert.equal(db.credits.length, 1, "no debit was recorded on any error path");
});
