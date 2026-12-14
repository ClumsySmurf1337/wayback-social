/* Tiers audit (2026-12-14): every tier / pass / subscription
 * state against pricing.yaml + the server entitlement code.
 * Run: node --test functions/api/tiers-audit.test.mjs
 * Pure checks + real SQLite (node:sqlite) behind a D1 wrapper.
 * No network (Clerk stubbed), no charges, no real keys. */
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";

import {
  CAPS, normalizeTier, tierGate, clampLimit, clampFromDate, resolveTier,
} from "../_lib/tier.js";
import { PASS_DEFS, passEntitlement, passState } from "../_lib/passes.js";
import {
  subscriptionEntitlement, mapStripeStatus, graceUntil,
  reportsAllowance, subscriptionFieldsFromStripe, maxTier,
} from "../_lib/subscription.js";
import {
  FETCH_TEXT_INCLUDED, CREDITS_PER_TOPUP, TOPUP_PRICE, spendableDebit,
} from "../_lib/credits.js";
import { tierSeats } from "../_lib/stripe-tier.js";
import { PACK_QUOTA_MONTHLY, onRequest as packsUpload } from "./packs-upload.js";
import { onRequest as packsList } from "./packs-list.js";
import { onRequest as linkLicence } from "./link-licence.js";
import { onRequest as evidenceUsage } from "./evidence-usage.js";
import { mintKey, keyHash } from "../_lib/dp2.js";
import { PRIVATE_PEM, PUBLIC_SPKI_B64 } from "./stripe-webhook-harness.mjs";
import { makeSessionToken } from "./credits-harness.mjs";
import { isJwksUrl, jwksResponse } from "./clerk-jwt-harness.mjs";

const NOW = Math.floor(Date.now() / 1000);
const DAY = 86400;

/* --- caps table: pricing.yaml values, every tier --- */
const EXPECTED = {
  free:    { archive_limit: 10,    find_networks: 2,  batch_targets: 1,
             fetch_text: 2,     evidence_reports: 0,  seats: 1 },
  starter: { archive_limit: 250,   find_networks: 7,  batch_targets: 10,
             fetch_text: 100,   evidence_reports: 0,  seats: 1 },
  pro:     { archive_limit: 2500,  find_networks: 14, batch_targets: 50,
             fetch_text: 1000,  evidence_reports: 0,  seats: 1 },
  studio:  { archive_limit: 25000, find_networks: 14, batch_targets: 200,
             fetch_text: 10000, evidence_reports: 10, seats: 5 },
};

test("caps: all tiers exact, bundle = studio, unknown = free", () => {
  assert.deepEqual(CAPS, EXPECTED);
  assert.equal(normalizeTier("bundle"), "studio");
  assert.equal(normalizeTier("nope"), "free");
  assert.equal(normalizeTier(null), "free");
  for (const [tier, caps] of Object.entries(EXPECTED)) {
    assert.equal(FETCH_TEXT_INCLUDED[tier], caps.fetch_text, tier + " fetch");
    assert.equal(tierSeats(tier), caps.seats, tier + " seats");
    assert.equal(clampLimit("999999", caps), caps.archive_limit, tier + " clamp");
    assert.equal(clampLimit(null, caps), Math.min(50, caps.archive_limit));
    assert.equal(clampLimit("0", caps), null);
    assert.equal(clampLimit("x", caps), null);
  }
  assert.equal(tierSeats("bundle"), 5);
  assert.deepEqual(PACK_QUOTA_MONTHLY,
    { free: 5, starter: 20, pro: 50, studio: 100 });
});

test("gates: keyword Pro+, deleted-diff/live-check Starter+, all tiers", () => {
  const gate = (tier, f) => tierGate({ tier }, f, f);
  assert.equal(gate("free", "keyword_search").status, 403);
  assert.equal(gate("starter", "keyword_search").body.required_tier, "pro");
  assert.equal(gate("pro", "keyword_search"), null);
  assert.equal(gate("studio", "keyword_search"), null);
  assert.equal(gate("bundle", "keyword_search"), null);
  assert.equal(gate("free", "deleted_diff").body.required_tier, "starter");
  for (const t of ["starter", "pro", "studio", "bundle"]) {
    assert.equal(gate(t, "deleted_diff"), null, t);
  }
});

test("date range: free clamped to last 2 years, paid/pass tiers not", () => {
  const now = new Date("2026-12-14T00:00:00Z");
  assert.equal(clampFromDate("free", "", now), "20241214");
  assert.equal(clampFromDate("free", "20200101", now), "20241214");
  assert.equal(clampFromDate("free", "20260101", now), "20260101");
  for (const t of ["starter", "pro", "studio"]) {
    assert.equal(clampFromDate(t, "20200101", now), "20200101", t);
    assert.equal(clampFromDate(t, "", now), "", t);
  }
});

/* --- passes: trial/sample/taster/week_pro, every state --- */
test("pass defs: trial/sample/taster/week_pro terms", () => {
  assert.deepEqual(PASS_DEFS, {
    trial:    { tier: "starter", durationSeconds: 7 * DAY, reports: 0,
                oncePerAccount: true,  priceCents: 0 },
    sample:   { tier: "starter", durationSeconds: DAY,     reports: 1,
                oncePerAccount: true,  priceCents: 50 },
    taster:   { tier: "starter", durationSeconds: 7 * DAY, reports: 1,
                oncePerAccount: true,  priceCents: 100 },
    week_pro: { tier: "pro",     durationSeconds: 7 * DAY, reports: 1,
                oncePerAccount: false, priceCents: 500 },
    admin_grant: { tier: "studio", durationSeconds: 100 * 365 * DAY,
                reports: 10000, oncePerAccount: true, priceCents: 0 },
  });
});

test("pass entitlement: active / expired / revoked / not-started", () => {
  const row = { kind: "sample", tier: "starter", status: "active",
    starts_at: NOW - 60, expires_at: NOW + DAY,
    reports_included: 1, reports_used: 0 };
  assert.equal(passEntitlement(row, NOW), "starter");
  assert.equal(passEntitlement({ ...row, expires_at: NOW }, NOW), null);
  assert.equal(passEntitlement({ ...row, status: "revoked" }, NOW), null);
  assert.equal(passEntitlement({ ...row, starts_at: NOW + 60 }, NOW), null);
  assert.equal(passState(row, NOW).status, "active");
  assert.equal(passState(row, NOW).reports_remaining, 1);
  assert.equal(passState({ ...row, expires_at: NOW - 1 }, NOW).status, "expired");
  assert.equal(passState({ ...row, status: "revoked" }, NOW).status, "revoked");
  // Week Pro caps are Pro caps; trial reports = 0.
  assert.equal(CAPS[PASS_DEFS.week_pro.tier].archive_limit, 2500);
  assert.equal(PASS_DEFS.trial.reports, 0);
});

/* --- subscriptions: every status/state --- */
test("subscription entitlement: active/cancelled/ended/past_due/unpaid", () => {
  const base = { tier: "pro", current_period_end: NOW + DAY, grace_until: null };
  assert.equal(subscriptionEntitlement({ ...base, status: "active" }, NOW), "pro");
  // Cancelled but period running: kept. Ended: dropped.
  assert.equal(subscriptionEntitlement({ ...base, status: "canceled" }, NOW), "pro");
  assert.equal(subscriptionEntitlement(
    { ...base, status: "canceled", current_period_end: NOW - 1 }, NOW), null);
  // Past due inside grace: kept; grace over: dropped.
  assert.equal(subscriptionEntitlement({ ...base, status: "past_due",
    current_period_end: NOW - DAY, grace_until: NOW + DAY }, NOW), "pro");
  assert.equal(subscriptionEntitlement({ ...base, status: "past_due",
    current_period_end: NOW - DAY, grace_until: NOW - 1 }, NOW), null);
  for (const s of ["unpaid", "incomplete", "paused-x", ""]) {
    assert.equal(subscriptionEntitlement({ ...base, status: s }, NOW), null, s);
  }
  assert.equal(mapStripeStatus("trialing"), "active");
  assert.equal(mapStripeStatus("paused"), "past_due");
  assert.equal(mapStripeStatus("incomplete_expired"), "canceled");
  assert.equal(graceUntil(null, NOW), NOW + 7 * DAY);
  assert.equal(graceUntil(NOW + DAY, NOW), NOW + DAY); // never extended
  assert.equal(maxTier("starter", "pro"), "pro");
  assert.equal(maxTier("studio", "free"), "studio");
});

test("immediate cancel ends at canceled_at, not period end", () => {
  const fields = subscriptionFieldsFromStripe({
    id: "sub_x", status: "canceled", cancel_at_period_end: false,
    canceled_at: NOW, current_period_end: NOW + 20 * DAY,
    metadata: { tier: "pro" }, items: { data: [] },
  }, {});
  assert.equal(fields.currentPeriodEnd, NOW);
  assert.equal(subscriptionEntitlement(
    { tier: "pro", status: fields.status,
      current_period_end: fields.currentPeriodEnd }, NOW + 60), null);
  // Cancel-at-period-end keeps the period end.
  const later = subscriptionFieldsFromStripe({
    id: "sub_y", status: "active", cancel_at_period_end: true,
    canceled_at: NOW, current_period_end: NOW + 20 * DAY,
    metadata: { tier: "pro" }, items: { data: [] },
  }, {});
  assert.equal(later.currentPeriodEnd, NOW + 20 * DAY);
});

test("evidence allowance: studio sub 10/mo roll, others 0", () => {
  const start = NOW - 40 * DAY;
  const rolled = reportsAllowance(
    { tier: "studio", reports_used_period: 9, reports_period_start: start }, NOW);
  assert.equal(rolled.included, 10);
  assert.equal(rolled.used, 0); // month rolled
  const current = reportsAllowance(
    { tier: "studio", reports_used_period: 10, reports_period_start: NOW - DAY }, NOW);
  assert.equal(current.remaining, 0);
  for (const t of ["free", "starter", "pro"]) {
    assert.equal(reportsAllowance({ tier: t }, NOW).included, 0, t);
  }
});

test("fetch credits: top-up 500/$15, spend only past included cap", () => {
  assert.equal(CREDITS_PER_TOPUP, 500);
  assert.equal(TOPUP_PRICE, 15);
  assert.deepEqual(spendableDebit(100, 100, 500),
    { debit: 0, shortfall: 0, excess: 0 });
  assert.deepEqual(spendableDebit(150, 100, 500),
    { debit: 50, shortfall: 0, excess: 50 });
  assert.deepEqual(spendableDebit(150, 100, 20),
    { debit: 20, shortfall: 30, excess: 50 });
});

/* --- integration: real SQLite, Clerk stubbed --- */
function makeDB() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    CREATE TABLE licences (key_hash TEXT PRIMARY KEY, tier TEXT, status TEXT,
      email TEXT, seats INTEGER DEFAULT 1, reports_used INTEGER DEFAULT 0);
    CREATE TABLE users (clerk_user_id TEXT PRIMARY KEY, email TEXT,
      licence_key_hash TEXT, tier TEXT DEFAULT 'free',
      status TEXT DEFAULT 'active', created_at INTEGER, updated_at INTEGER);
    CREATE TABLE subscriptions (id INTEGER PRIMARY KEY AUTOINCREMENT,
      clerk_user_id TEXT, email TEXT, stripe_customer_id TEXT,
      stripe_subscription_id TEXT UNIQUE, stripe_price_id TEXT, tier TEXT,
      billing_period TEXT DEFAULT 'month', status TEXT,
      current_period_end INTEGER, cancel_at_period_end INTEGER DEFAULT 0,
      grace_until INTEGER, reports_used_period INTEGER DEFAULT 0,
      reports_period_start INTEGER, created_at INTEGER, updated_at INTEGER);
    CREATE TABLE passes (id INTEGER PRIMARY KEY AUTOINCREMENT,
      clerk_user_id TEXT, email TEXT, kind TEXT, tier TEXT,
      starts_at INTEGER, expires_at INTEGER,
      reports_included INTEGER DEFAULT 0, reports_used INTEGER DEFAULT 0,
      stripe_session_id TEXT, stripe_payment_intent TEXT,
      status TEXT DEFAULT 'active', created_at INTEGER);
    CREATE TABLE evidence_report_logs (idempotency_key TEXT PRIMARY KEY,
      key_hash TEXT, created_at INTEGER);
    CREATE TABLE pack_uploads (key_hash TEXT, sha256 TEXT, object_key TEXT,
      size INTEGER, tier TEXT, created_at INTEGER,
      PRIMARY KEY (key_hash, sha256));`);
  return {
    sqlite,
    prepare(sql) {
      return {
        bind: (...args) => ({
          run: async () => {
            const r = sqlite.prepare(sql).run(...args);
            return { success: true,
              meta: { changes: Number(r.changes),
                      last_row_id: Number(r.lastInsertRowid) } };
          },
          first: async () => sqlite.prepare(sql).get(...args) ?? null,
          all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
        }),
        run: async () => {
          const r = sqlite.prepare(sql).run();
          return { success: true, meta: { changes: Number(r.changes) } };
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
    if (sess) return { ok: true, json: async () =>
      ({ status: "active", user_id: sess[1] }) };
    const user = u.match(/\/v1\/users\/(.+)$/);
    if (user) return { ok: true, json: async () => ({
      email_addresses: [{ id: "em_1",
        email_address: user[1] + "@example.com" }],
      primary_email_address_id: "em_1" }) };
    return { ok: false, status: 404, json: async () => ({}) };
  };
}

const env = (db, extra = {}) => ({ DB: db,
  CLERK_SECRET_KEY: "sk_test_dummy",
  LICENCE_ED25519_PUBLIC_KEY: PUBLIC_SPKI_B64, ...extra });
const auth = (userId) => ({
  Authorization: "Bearer " + makeSessionToken(
    { sid: "sess_" + userId, sub: userId }) });
async function call(fn, db, path, { method = "GET", userId, body, extra } = {}) {
  const res = await fn({ env: env(db, extra), request: new Request(
    "https://example.com" + path, { method,
      headers: { ...(userId ? auth(userId) : {}),
        "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined }) });
  return { status: res.status, body: await res.json() };
}
function seedSub(db, over = {}) {
  const r = { clerk_user_id: "user_sub", email: "user_sub@example.com",
    stripe_subscription_id: "sub_1", tier: "pro", status: "active",
    current_period_end: NOW + 20 * DAY, grace_until: null,
    reports_used_period: 0, reports_period_start: NOW - DAY,
    created_at: NOW, updated_at: NOW, ...over };
  db.sqlite.prepare(`INSERT INTO subscriptions (clerk_user_id, email,
    stripe_subscription_id, tier, status, current_period_end, grace_until,
    reports_used_period, reports_period_start, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(r.clerk_user_id, r.email,
    r.stripe_subscription_id, r.tier, r.status, r.current_period_end,
    r.grace_until, r.reports_used_period, r.reports_period_start,
    r.created_at, r.updated_at);
  return r;
}
function seedPass(db, over = {}) {
  const r = { clerk_user_id: "user_pass", email: "user_pass@example.com",
    kind: "sample", tier: "starter", starts_at: NOW - 60,
    expires_at: NOW + DAY, reports_included: 1, reports_used: 0,
    status: "active", created_at: NOW, ...over };
  db.sqlite.prepare(`INSERT INTO passes (clerk_user_id, email, kind, tier,
    starts_at, expires_at, reports_included, reports_used, status, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(r.clerk_user_id, r.email, r.kind,
    r.tier, r.starts_at, r.expires_at, r.reports_included, r.reports_used,
    r.status, r.created_at);
  return r;
}

test("link-licence: refunded licence neither links nor shows linked", async () => {
  installClerkStub();
  const db = makeDB();
  const key = mintKey("studio", PRIVATE_PEM);
  const hash = await keyHash(key);
  db.sqlite.prepare(
    "INSERT INTO licences (key_hash, tier, status, email, seats) VALUES (?,?,?,?,5)")
    .run(hash, "studio", "revoked", "buyer@example.com");
  const post = await call(linkLicence, db, "/api/link-licence",
    { method: "POST", userId: "user_new", body: { licence_key: key } });
  assert.equal(post.status, 403);
  assert.equal(post.body.licence_status, "revoked");
  // Previously linked, then refunded: GET drops the tier.
  db.sqlite.prepare(`INSERT INTO users (clerk_user_id, email,
    licence_key_hash, tier, created_at, updated_at) VALUES (?,?,?,?,?,?)`)
    .run("user_old", "user_old@example.com", hash, "studio", NOW, NOW);
  const get = await call(linkLicence, db, "/api/link-licence",
    { userId: "user_old" });
  assert.equal(get.body.tier, null);
  assert.equal(get.body.licence_status, "revoked");
  assert.equal(get.body.effective_tier, "free");
});

test("link-licence: ended subscription reported, grants no tier", async () => {
  installClerkStub();
  const db = makeDB();
  seedSub(db, { status: "canceled", current_period_end: NOW - DAY });
  const get = await call(linkLicence, db, "/api/link-licence",
    { userId: "user_sub" });
  assert.equal(get.body.subscription.status, "canceled");
  assert.equal(get.body.effective_tier, "free");
  // Past-due inside grace still entitled + reported.
  const db2 = makeDB();
  seedSub(db2, { status: "past_due", current_period_end: NOW - DAY,
    grace_until: NOW + 6 * DAY });
  const get2 = await call(linkLicence, db2, "/api/link-licence",
    { userId: "user_sub" });
  assert.equal(get2.body.subscription.status, "past_due");
  assert.equal(get2.body.effective_tier, "pro");
});

test("evidence: sample pass 0/1 -> consume -> 1/1 -> refused", async () => {
  installClerkStub();
  const db = makeDB();
  seedPass(db);
  const get = await call(evidenceUsage, db, "/api/evidence-usage",
    { userId: "user_pass" });
  assert.equal(get.body.included, 1);
  assert.equal(get.body.used, 0);
  assert.equal(get.body.pass.reports_remaining, 1);
  const post = await call(evidenceUsage, db, "/api/evidence-usage",
    { method: "POST", userId: "user_pass",
      body: { idempotency_key: "audit-1" } });
  assert.equal(post.status, 200, JSON.stringify(post.body));
  assert.equal(post.body.allowance_source, "pass");
  assert.equal(post.body.used, 1);
  const again = await call(evidenceUsage, db, "/api/evidence-usage",
    { method: "POST", userId: "user_pass",
      body: { idempotency_key: "audit-2" } });
  assert.equal(again.status, 403);
});

test("evidence: linked one-time Studio licence counts on account path", async () => {
  installClerkStub();
  const db = makeDB();
  const hash = createHash("sha256").update("k").digest("hex");
  db.sqlite.prepare(`INSERT INTO licences (key_hash, tier, status, email,
    seats, reports_used) VALUES (?,?,?,?,5,3)`)
    .run(hash, "studio", "active", "user_studio@example.com");
  db.sqlite.prepare(`INSERT INTO users (clerk_user_id, email,
    licence_key_hash, tier, created_at, updated_at) VALUES (?,?,?,?,?,?)`)
    .run("user_studio", "user_studio@example.com", hash, "studio", NOW, NOW);
  const get = await call(evidenceUsage, db, "/api/evidence-usage",
    { userId: "user_studio" });
  assert.equal(get.body.included, 10);
  assert.equal(get.body.used, 3);
  assert.equal(get.body.licence.reports_remaining, 7);
  const post = await call(evidenceUsage, db, "/api/evidence-usage",
    { method: "POST", userId: "user_studio",
      body: { idempotency_key: "audit-3" } });
  assert.equal(post.body.allowance_source, "licence");
  assert.equal(post.body.used, 4);
});

test("cloud packs: subscription account lists + uploads, suspended refused", async () => {
  installClerkStub();
  const db = makeDB();
  seedSub(db, { tier: "studio" });
  const packs = new Map();
  const extra = { PACKS: {
    put: async (k, v) => packs.set(k, v),
    get: async (k) => packs.has(k)
      ? { body: packs.get(k), size: packs.get(k).byteLength } : null,
  } };
  const list = await call(packsList, db, "/api/packs-list",
    { userId: "user_sub", extra });
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.equal(list.body.tier, "studio");
  assert.equal(list.body.quota.included, 100);
  const bytes = new TextEncoder().encode("zip-bytes");
  const sha = createHash("sha256").update(bytes).digest("hex");
  const decl = await call(packsUpload, db, "/api/packs-upload",
    { method: "POST", userId: "user_sub", extra,
      body: { size: bytes.byteLength, sha256: sha } });
  assert.equal(decl.status, 200, JSON.stringify(decl.body));
  assert.match(decl.body.required_headers.Authorization, /Bearer/);
  const put = await packsUpload({ env: env(db, extra), request: new Request(
    "https://example.com/api/packs-upload", { method: "PUT", body: bytes,
      headers: { ...auth("user_sub"), "x-pack-sha256": sha,
        "x-pack-size": String(bytes.byteLength) } }) });
  assert.equal(put.status, 200, JSON.stringify(await put.clone().json()));
  const list2 = await call(packsList, db, "/api/packs-list",
    { userId: "user_sub", extra });
  assert.equal(list2.body.packs.length, 1);
  // Suspended account: refused even with a live subscription.
  db.sqlite.prepare(`INSERT INTO users (clerk_user_id, email, tier, status,
    created_at, updated_at) VALUES (?,?,?,?,?,?)`)
    .run("user_sub", "user_sub@example.com", "free", "suspended", NOW, NOW);
  const denied = await call(packsList, db, "/api/packs-list",
    { userId: "user_sub", extra });
  assert.equal(denied.status, 403);
});

test("resolveTier: suspended account behind active licence drops to free", async () => {
  const db = makeDB();
  const key = mintKey("pro", PRIVATE_PEM);
  const hash = await keyHash(key);
  db.sqlite.prepare(
    "INSERT INTO licences (key_hash, tier, status, email) VALUES (?,?,?,?)")
    .run(hash, "pro", "active", "bad@example.com");
  db.sqlite.prepare(`INSERT INTO users (clerk_user_id, email,
    licence_key_hash, tier, status, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?)`)
    .run("user_bad", "bad@example.com", hash, "pro", "suspended", NOW, NOW);
  const info = await resolveTier(env(db), new Request(
    "https://example.com/api/cdx?url=x",
    { headers: { "x-licence-key": key } }));
  assert.equal(info.tier, "free");
  assert.equal(info.flag, "licence_suspended");
  // Unsuspended: same key resolves Pro caps.
  db.sqlite.prepare("UPDATE users SET status = 'active'").run();
  const ok = await resolveTier(env(db), new Request(
    "https://example.com/api/cdx?url=x",
    { headers: { "x-licence-key": key } }));
  assert.equal(ok.tier, "pro");
  assert.equal(ok.caps.archive_limit, 2500);
});

/* --- regression: bundle / ended-sub / reports-month edges --- */
test("maxTier + entitlement: bundle=studio, cancel-at-period-end ends", () => {
  assert.equal(maxTier("bundle", "starter"), "studio");
  assert.equal(maxTier("free", "bundle"), "studio");
  const row = { tier: "studio", status: "active",
    cancel_at_period_end: 1, current_period_end: NOW - 1 };
  assert.equal(subscriptionEntitlement(row, NOW), null);
  assert.equal(subscriptionEntitlement(
    { ...row, current_period_end: NOW + DAY }, NOW), "studio");
  // No cancel flag: active still entitles (Stripe owns status).
  assert.equal(subscriptionEntitlement(
    { ...row, cancel_at_period_end: 0 }, NOW), "studio");
});

test("reportsAllowance: null anchor starts month; Jan 31 rolls cleanly", () => {
  const fresh = reportsAllowance(
    { tier: "studio", reports_used_period: 3,
      reports_period_start: null }, NOW);
  assert.equal(fresh.included, 10);
  assert.equal(fresh.used, 3);
  assert.equal(fresh.periodStart, NOW);
  const jan31 = Math.floor(Date.UTC(2026, 0, 31) / 1000);
  const mar1 = Math.floor(Date.UTC(2026, 2, 1) / 1000);
  const rolled = reportsAllowance(
    { tier: "studio", reports_used_period: 10,
      reports_period_start: jan31 }, mar1);
  assert.equal(rolled.used, 0);
  assert.equal(rolled.periodStart,
    Math.floor(Date.UTC(2026, 1, 28) / 1000)); // Feb 28, not Mar 3
  const apr1 = Math.floor(Date.UTC(2026, 3, 1) / 1000);
  const rolled2 = reportsAllowance(
    { tier: "studio", reports_used_period: 10,
      reports_period_start: jan31 }, apr1);
  assert.equal(rolled2.periodStart,
    Math.floor(Date.UTC(2026, 2, 31) / 1000)); // back to Mar 31
});
