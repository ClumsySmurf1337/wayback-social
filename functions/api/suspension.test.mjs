// Suspension mechanism tests (prod gap audit §3, migration 0009).
// Run: node --test functions/api/suspension.test.mjs
// No network, no real Clerk/D1 — a small in-memory fake D1 below
// pattern-matches the SQL the suspension helpers + endpoints use,
// and the Clerk fetch stub comes from credits-harness.mjs. The
// Ed25519 keypair is the harness's throwaway test pair.
import test from "node:test";
import assert from "node:assert/strict";

import { mintKey, keyHash } from "../_lib/dp2.js";
import {
  SUSPENDED_ERROR, isLicenceSuspended, isUserSuspended,
  suspensionForKey, suspendUser, unsuspendUser,
  suspendLicence, unsuspendLicence,
} from "../_lib/suspension.js";
import { onRequest as admin } from "./admin.js";
import { onRequest as licenceCheck } from "./licence-check.js";
import { onRequest as linkLicence } from "./link-licence.js";
import { onRequest as evidenceUsage } from "./evidence-usage.js";
import { onRequest as packsUpload } from "./packs-upload.js";
import { onRequest as creditsSpend } from "./credits/spend.js";
import { onRequest as creditsBalance } from "./credits/balance.js";
import { PRIVATE_PEM, PUBLIC_SPKI_B64 } from "./stripe-webhook-harness.mjs";
import { installClerkFetchStub, makeSessionToken } from "./credits-harness.mjs";

const ADMIN_SECRET = "test-admin-secret";

/** In-memory fake D1. opts.missingSchema simulates migration 0009
 * not yet applied: users.status / licences.suspended_at /
 * admin_audit_log do not exist. */
function makeFakeDB(opts = {}) {
  const missing = !!opts.missingSchema;
  const licences = new Map(); // key_hash -> row
  const users = new Map(); // clerk_user_id -> row
  const audit = [];
  const credits = [];
  const evidenceLogs = new Set();
  const schemaError = (what) => new Error(`no such ${what}`);
  return {
    licences, users, audit, credits,
    seedLicence(row) { licences.set(row.key_hash, { reports_used: 0, seats: 1, status: "active", ...row }); },
    seedUser(row) {
      users.set(row.clerk_user_id, {
        licence_key_hash: null, tier: "free", status: "active",
        suspended_at: null, suspension_reason: null,
        created_at: 1, updated_at: 1, ...row,
      });
    },
    prepare(sql) {
      const s = sql.replace(/\s+/g, " ");
      return {
        bind(...args) {
          return {
            async first() {
              if (s.includes("FROM licences WHERE key_hash")) {
                const r = licences.get(args[0]);
                return r ? { ...r } : null;
              }
              if (s.includes("FROM users")) {
                if (missing && s.includes("status")) throw schemaError("column: users.status");
                let rows = [...users.values()];
                if (s.includes("WHERE clerk_user_id")) rows = rows.filter((u) => u.clerk_user_id === args[0]);
                else if (s.includes("WHERE email")) rows = rows.filter((u) => u.email === args[0]);
                else if (s.includes("WHERE licence_key_hash")) rows = rows.filter((u) => u.licence_key_hash === args[0]);
                if (s.includes("status = 'suspended'")) rows = rows.filter((u) => u.status === "suspended");
                return rows[0] ? { ...rows[0] } : null;
              }
              if (s.includes("FROM evidence_report_logs")) {
                return evidenceLogs.has(args[0]) ? { idempotency_key: args[0] } : null;
              }
              if (s.includes("FROM credit_ledger") && s.includes("SUM(delta)")) {
                const total = credits
                  .filter((c) => c.clerk_user_id === args[0] ||
                    (c.clerk_user_id == null && c.email === args[1]))
                  .reduce((sum, c) => sum + c.delta, 0);
                return { balance: total };
              }
              return null;
            },
            async all() {
              if (s.includes("FROM licences WHERE email")) {
                if (missing && s.includes("suspended_at")) throw schemaError("column: licences.suspended_at");
                return { results: [...licences.values()]
                  .filter((r) => r.email === args[0]).map((r) => ({ ...r })) };
              }
              return { results: [] };
            },
            async run() {
              const changes = (n) => ({ success: true, meta: { changes: n } });
              if (s.includes("INSERT INTO admin_audit_log")) {
                if (missing) throw schemaError("table: admin_audit_log");
                const [action, target_type, target_id, reason, created_at] = args;
                audit.push({ action, target_type, target_id, reason, created_at });
                return changes(1);
              }
              if (s.includes("UPDATE users SET status")) {
                if (missing) throw schemaError("column: users.status");
                const suspended = s.includes("SET status = 'suspended'");
                const value = args[args.length - 1];
                let n = 0;
                for (const u of users.values()) {
                  const match = s.includes("WHERE clerk_user_id")
                    ? u.clerk_user_id === value : u.email === value;
                  if (!match) continue;
                  u.status = suspended ? "suspended" : "active";
                  u.suspended_at = suspended ? args[0] : null;
                  u.suspension_reason = suspended ? args[1] : null;
                  n++;
                }
                return changes(n);
              }
              if (s.includes("INSERT INTO users")) {
                if (s.includes("'suspended'")) { // tombstone insert
                  if (missing) throw schemaError("column: users.status");
                  const [clerk_user_id, email, suspended_at, reason, created_at, updated_at] = args;
                  const existing = users.get(clerk_user_id);
                  if (existing) {
                    Object.assign(existing, { status: "suspended", suspended_at, suspension_reason: reason, updated_at });
                  } else {
                    users.set(clerk_user_id, {
                      clerk_user_id, email, licence_key_hash: null, tier: "free",
                      status: "suspended", suspended_at, suspension_reason: reason,
                      created_at, updated_at,
                    });
                  }
                  return changes(1);
                }
                // link-licence upsert
                const [clerk_user_id, email, licence_key_hash, tier, created_at, updated_at] = args;
                const existing = users.get(clerk_user_id);
                if (existing) Object.assign(existing, { email, licence_key_hash, tier, updated_at });
                else users.set(clerk_user_id, {
                  clerk_user_id, email, licence_key_hash, tier, status: "active",
                  suspended_at: null, suspension_reason: null, created_at, updated_at,
                });
                return changes(1);
              }
              if (s.includes("UPDATE licences SET status")) {
                if (missing && s.includes("suspended_at")) throw schemaError("column: licences.suspended_at");
                const toSuspended = s.includes("SET status = 'suspended'");
                const value = args[args.length - 1];
                let n = 0;
                for (const r of licences.values()) {
                  const match = s.includes("WHERE key_prefix")
                    ? r.key_prefix === value : r.email === value;
                  if (!match) continue;
                  if (toSuspended && r.status !== "active") continue;
                  if (!toSuspended && r.status !== "suspended") continue;
                  r.status = toSuspended ? "suspended" : "active";
                  r.suspended_at = toSuspended ? args[0] : null;
                  r.suspension_reason = toSuspended ? args[1] : null;
                  n++;
                }
                return changes(n);
              }
              if (s.includes("INSERT OR IGNORE INTO evidence_report_logs")) {
                if (evidenceLogs.has(args[0])) return changes(0);
                evidenceLogs.add(args[0]);
                return changes(1);
              }
              if (s.includes("UPDATE licences SET reports_used")) {
                const r = licences.get(args[0]);
                if (r) r.reports_used += 1;
                return changes(r ? 1 : 0);
              }
              if (s.includes("INSERT OR IGNORE INTO credit_ledger")) {
                const [clerk_user_id, email, delta, kind, ref] = args;
                if (ref != null && credits.some((c) => c.ref === ref)) return changes(0);
                credits.push({ clerk_user_id, email, delta, kind, ref });
                return changes(1);
              }
              if (s.includes("UPDATE credit_ledger SET clerk_user_id")) {
                let n = 0;
                for (const c of credits) {
                  if (c.clerk_user_id == null && c.email === args[1]) { c.clerk_user_id = args[0]; n++; }
                }
                return changes(n);
              }
              return changes(0);
            },
          };
        },
      };
    },
  };
}

async function setup(opts = {}) {
  const db = makeFakeDB(opts);
  const key = mintKey(opts.tier || "studio", PRIVATE_PEM);
  const hash = await keyHash(key);
  db.seedLicence({
    key_hash: hash, key_prefix: key.slice(0, 24),
    tier: opts.tier || "studio", email: "buyer@example.com",
    status: opts.licenceStatus || "active",
  });
  db.seedUser({
    clerk_user_id: "user_test123", email: "buyer@example.com",
    licence_key_hash: hash, tier: opts.tier || "studio",
    status: opts.userStatus || "active",
  });
  const env = {
    DB: db,
    ADMIN_SECRET,
    CLERK_SECRET_KEY: "sk_test_clerk_dummy",
    LICENCE_ED25519_PUBLIC_KEY: PUBLIC_SPKI_B64,
    LICENCE_SECRET: "test-dp1-secret",
  };
  return { db, env, key, hash };
}

async function call(handler, env, path, { method = "POST", body, headers = {} } = {}) {
  const req = new Request(`https://example.com${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await handler({ request: req, env });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

const postAdmin = (env, body, secret = ADMIN_SECRET) =>
  call(admin, env, "/api/admin", {
    body, headers: secret === null ? {} : { "x-admin-secret": secret },
  });

// --- helpers -------------------------------------------------------

test("helpers: licence/user suspension reads, combined check", async () => {
  const { db, hash } = await setup();
  assert.equal(await isLicenceSuspended(db, hash), false);
  assert.equal(await isUserSuspended(db, { clerkUserId: "user_test123" }), false);
  assert.deepEqual(await suspensionForKey(db, hash, "buyer@example.com"),
    { suspended: false, scope: null });

  await suspendLicence(db, { keyPrefix: db.licences.get(hash).key_prefix, reason: "abuse" });
  assert.equal(await isLicenceSuspended(db, hash), true);
  assert.deepEqual(await suspensionForKey(db, hash, "buyer@example.com"),
    { suspended: true, scope: "licence" });

  await unsuspendLicence(db, { keyPrefix: db.licences.get(hash).key_prefix });
  assert.equal(await isLicenceSuspended(db, hash), false);

  await suspendUser(db, { email: "buyer@example.com", reason: "spam" });
  assert.equal(await isUserSuspended(db, { email: "buyer@example.com" }), true);
  assert.equal(await isUserSuspended(db, { licenceKeyHash: hash }), true);
  assert.deepEqual(await suspensionForKey(db, hash, "buyer@example.com"),
    { suspended: true, scope: "user" });
  assert.equal(db.audit.length, 3);
  assert.equal(db.audit[0].action, "suspend_licence");
  assert.ok(!JSON.stringify(db.audit).includes(hash), "audit never stores the key hash");
});

test("helpers: unsuspend never resurrects revoked; suspend never overwrites it", async () => {
  const { db, hash } = await setup({ licenceStatus: "revoked" });
  const prefix = db.licences.get(hash).key_prefix;
  assert.equal((await suspendLicence(db, { keyPrefix: prefix })).updated, 0);
  assert.equal(db.licences.get(hash).status, "revoked");
  assert.equal((await unsuspendLicence(db, { keyPrefix: prefix })).updated, 0);
  assert.equal(db.licences.get(hash).status, "revoked");
});

test("helpers: pre-emptive email ban writes a tombstone that bites by email", async () => {
  const db = makeFakeDB();
  const r = await suspendUser(db, { email: "bad@example.com", reason: "chargeback fraud" });
  assert.equal(r.updated, 1);
  assert.equal(r.clerkUserId, null);
  assert.equal(await isUserSuspended(db, { email: "bad@example.com" }), true);
  await unsuspendUser(db, { email: "bad@example.com" });
  assert.equal(await isUserSuspended(db, { email: "bad@example.com" }), false);
});

test("helpers: missing migration 0009 -> reads say not suspended, never throw", async () => {
  const { db, hash } = await setup({ missingSchema: true });
  assert.equal(await isLicenceSuspended(db, hash), false);
  assert.equal(await isUserSuspended(db, { clerkUserId: "user_test123", email: "buyer@example.com" }), false);
  assert.deepEqual(await suspensionForKey(db, hash, "buyer@example.com"),
    { suspended: false, scope: null });
  await assert.rejects(() => suspendUser(db, { email: "buyer@example.com" }), /no such/);
});

// --- admin endpoint ------------------------------------------------

test("admin: unset ADMIN_SECRET -> 503, never open; wrong/missing secret -> 401", async () => {
  const { env } = await setup();
  const noSecret = { ...env };
  delete noSecret.ADMIN_SECRET;
  assert.equal((await postAdmin(noSecret, { action: "status", email: "buyer@example.com" })).status, 503);
  assert.equal((await postAdmin(env, { action: "status", email: "buyer@example.com" }, "wrong")).status, 401);
  assert.equal((await postAdmin(env, { action: "status", email: "buyer@example.com" }, null)).status, 401);
  assert.equal((await call(admin, env, "/api/admin", { method: "GET" })).status, 405);
});

test("admin: suspend/unsuspend user + status lookup + audit + Clerk ban", async () => {
  const { db, env } = await setup();
  const fetchCalls = [];
  installClerkFetchStub(fetchCalls);

  const s = await postAdmin(env, { action: "suspend_user", email: "buyer@example.com", reason: "abuse" });
  assert.equal(s.status, 200);
  assert.equal(s.body.updated, 1);
  assert.equal(s.body.clerk_user_id, "user_test123");
  assert.equal(s.body.clerk_ban, true);
  assert.ok(fetchCalls.some((c) => c.url.endsWith("/v1/users/user_test123/ban") && c.method === "POST"));
  assert.equal(db.users.get("user_test123").status, "suspended");
  assert.equal(db.audit.at(-1).action, "suspend_user");

  const st = await postAdmin(env, { action: "status", email: "buyer@example.com" });
  assert.equal(st.body.user.status, "suspended");
  assert.equal(st.body.licences.length, 1);
  assert.equal(st.body.licences[0].status, "active");

  const u = await postAdmin(env, { action: "unsuspend_user", clerk_user_id: "user_test123" });
  assert.equal(u.body.clerk_unban, true);
  assert.equal(db.users.get("user_test123").status, "active");
});

test("admin: Clerk ban failure is reported, D1 suspension still applies", async () => {
  const { db, env } = await setup();
  globalThis.fetch = async () => ({
    ok: false, status: 500, json: async () => ({}), text: async () => "boom",
  });
  const s = await postAdmin(env, { action: "suspend_user", clerk_user_id: "user_test123" });
  assert.equal(s.status, 200);
  assert.equal(s.body.clerk_ban, false);
  assert.equal(db.users.get("user_test123").status, "suspended");
});

test("admin: suspend/unsuspend licence by prefix and by email; validation", async () => {
  const { db, env, hash } = await setup();
  const prefix = db.licences.get(hash).key_prefix;
  assert.equal((await postAdmin(env, { action: "suspend_licence", key_prefix: prefix })).body.updated, 1);
  assert.equal(db.licences.get(hash).status, "suspended");
  assert.equal((await postAdmin(env, { action: "unsuspend_licence", email: "buyer@example.com" })).body.updated, 1);
  assert.equal(db.licences.get(hash).status, "active");

  assert.equal((await postAdmin(env, { action: "nope" })).status, 400);
  assert.equal((await postAdmin(env, { action: "suspend_user" })).status, 400);
  assert.equal((await postAdmin(env, { action: "suspend_user", email: "not-an-email" })).status, 400);
  assert.equal((await postAdmin(env, { action: "suspend_licence", key_prefix: "DP2-STUDIO-fullkeywithsignature" })).status, 400);
});

test("admin: missing migration 0009 -> honest 503", async () => {
  const { env } = await setup({ missingSchema: true });
  const s = await postAdmin(env, { action: "suspend_user", email: "buyer@example.com" });
  assert.equal(s.status, 503);
  assert.match(s.body.error, /0009_suspension/);
});

// --- enforcement ---------------------------------------------------

test("enforcement: suspended licence refused 403 everywhere; unsuspend restores", async () => {
  const { db, env, key, hash } = await setup();
  installClerkFetchStub([]);
  await suspendLicence(db, { keyPrefix: db.licences.get(hash).key_prefix, reason: "abuse" });

  const check = await call(licenceCheck, env, "/api/licence-check", { body: { key } });
  assert.equal(check.status, 403);
  assert.equal(check.body.valid, false);
  assert.equal(check.body.error, SUSPENDED_ERROR);

  const evGet = await call(evidenceUsage, env,
    `/api/evidence-usage?key=${encodeURIComponent(key)}`, { method: "GET" });
  assert.equal(evGet.status, 403);
  assert.equal(evGet.body.error, SUSPENDED_ERROR);

  const evPost = await call(evidenceUsage, env, "/api/evidence-usage",
    { body: { key, idempotency_key: "r1" } });
  assert.equal(evPost.status, 403);

  const pack = await call(packsUpload, env, "/api/packs-upload",
    { body: { key, size: 100, sha256: "a".repeat(64) } });
  assert.equal(pack.status, 403);
  assert.equal(pack.body.error, SUSPENDED_ERROR);

  const spend = await call(creditsSpend, env, "/api/credits/spend",
    { body: { key, fetched: 10, idempotency_key: "s1" } });
  assert.equal(spend.status, 403);
  assert.equal(spend.body.error, SUSPENDED_ERROR);

  const bal = await call(creditsBalance, env,
    `/api/credits/balance?key=${encodeURIComponent(key)}`, { method: "GET" });
  assert.equal(bal.status, 403);

  await unsuspendLicence(db, { keyPrefix: db.licences.get(hash).key_prefix });
  const check2 = await call(licenceCheck, env, "/api/licence-check", { body: { key } });
  assert.equal(check2.status, 200);
  assert.equal(check2.body.valid, true);
});

test("enforcement: suspended user refused even with an active licence", async () => {
  const { db, env, key } = await setup({ userStatus: "suspended" });
  installClerkFetchStub([]);
  const token = makeSessionToken({});

  const check = await call(licenceCheck, env, "/api/licence-check", { body: { key } });
  assert.equal(check.status, 403);
  assert.equal(check.body.error, SUSPENDED_ERROR);

  const link = await call(linkLicence, env, "/api/link-licence",
    { method: "GET", headers: { Authorization: `Bearer ${token}` } });
  assert.equal(link.status, 403);
  assert.equal(link.body.error, SUSPENDED_ERROR);

  const bal = await call(creditsBalance, env, "/api/credits/balance",
    { method: "GET", headers: { Authorization: `Bearer ${token}` } });
  assert.equal(bal.status, 403);

  const spend = await call(creditsSpend, env, "/api/credits/spend",
    { body: { key, fetched: 10, idempotency_key: "s2" } });
  assert.equal(spend.status, 403);
  assert.equal(db.credits.length, 0, "nothing debited while suspended");
});

test("enforcement: revoked licence behaviour unchanged (no suspended error)", async () => {
  const { env, key } = await setup({ licenceStatus: "revoked" });
  const check = await call(licenceCheck, env, "/api/licence-check", { body: { key } });
  assert.equal(check.status, 200);
  assert.equal(check.body.valid, false);
  assert.equal(check.body.status, "revoked");

  const spend = await call(creditsSpend, env, "/api/credits/spend",
    { body: { key, fetched: 10, idempotency_key: "s3" } });
  assert.equal(spend.status, 403);
  assert.match(spend.body.error, /licence revoked/);
});

test("enforcement: pre-migration (0009 missing) endpoints keep working", async () => {
  const { env, key } = await setup({ missingSchema: true });
  const check = await call(licenceCheck, env, "/api/licence-check", { body: { key } });
  assert.equal(check.status, 200);
  assert.equal(check.body.valid, true);
  const bal = await call(creditsBalance, env,
    `/api/credits/balance?key=${encodeURIComponent(key)}`, { method: "GET" });
  assert.equal(bal.status, 200);
});
