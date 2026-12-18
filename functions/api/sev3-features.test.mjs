// Sev3 feature-gap fixes (audit 2026-12-15 §2): Studio seat
// invites + web replay-text charging. Real SQLite (node:sqlite)
// behind a D1 wrapper; Clerk + upstream capture stubbed.
// Run: node --test functions/api/sev3-features.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

import { onRequest as seats } from "./seats.js";
import { onRequest as replayText } from "./replay-text.js";
import { extractPostText, chargeForFetch } from "../_lib/replay-text.js";
import { resolveTier, resolveSearchTier } from "../_lib/tier.js";
import { makeSessionToken } from "./credits-harness.mjs";
import { isJwksUrl, jwksResponse } from "./clerk-jwt-harness.mjs";
import { PUBLIC_SPKI_B64 } from "./stripe-webhook-harness.mjs";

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
    CREATE TABLE credit_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT,
      clerk_user_id TEXT, email TEXT NOT NULL, delta INTEGER NOT NULL,
      kind TEXT NOT NULL, ref TEXT, stripe_session_id TEXT,
      stripe_payment_intent TEXT, note TEXT, created_at INTEGER NOT NULL);
    CREATE UNIQUE INDEX idx_credit_ledger_ref ON credit_ledger(ref) WHERE ref IS NOT NULL;`);
  return {
    sqlite,
    prepare(sql) {
      return {
        bind: (...args) => ({
          run: async () => {
            const r = sqlite.prepare(sql).run(...args);
            return { success: true, meta: { changes: Number(r.changes),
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

const CAPTURE_HTML = `<html><head><title>jack on X</title>
<meta property="og:description" content="just setting up my twttr"></head>
<body><nav>Home Explore</nav><article><p>just setting up my twttr</p></article>
<script>var x=1</script></body></html>`;
const WALL_HTML = `<html><head><title>Log in</title></head>
<body><p>Log in to see this post</p></body></html>`;

function installFetchStub() {
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (isJwksUrl(u)) return jwksResponse();
    const sess = u.match(/\/v1\/sessions\/sess_(.+)$/);
    if (sess) return { ok: true, json: async () =>
      ({ status: "active", user_id: sess[1] }) };
    const user = u.match(/\/v1\/users\/([^/]+)$/);
    if (user && (opts.method || "GET") === "GET") {
      return { ok: true, json: async () => ({
        email_addresses: [{ id: "em_1",
          email_address: user[1] + "@example.com" }],
        primary_email_address_id: "em_1",
        public_metadata: {} }) };
    }
    if (u.includes("api.clerk.com")) {
      return { ok: true, json: async () => ({}) };
    }
    if (u.includes("web.archive.org")) {
      const wall = u.includes("wall");
      return { ok: true, status: 200,
        headers: { get: (h) => h.toLowerCase() === "content-type"
          ? "text/html" : null },
        text: async () => wall ? WALL_HTML : CAPTURE_HTML };
    }
    return { ok: false, status: 404, json: async () => ({}),
      headers: { get: () => null }, text: async () => "" };
  };
}
installFetchStub();

const env = (db) => ({ DB: db, CLERK_SECRET_KEY: "sk_test_dummy",
  LICENCE_ED25519_PUBLIC_KEY: PUBLIC_SPKI_B64 });
const authReq = (userId, method = "GET", body) => new Request(
  "https://deletedproof.pages.dev/api/seats", {
    method,
    headers: { Authorization: "Bearer " +
      makeSessionToken({ sid: "sess_" + userId, sub: userId }),
      "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
const now = () => Math.floor(Date.now() / 1000);

function seedStudioSub(db, userId) {
  db.sqlite.prepare(
    `INSERT INTO subscriptions (clerk_user_id, email, stripe_subscription_id,
     tier, status, current_period_end, created_at, updated_at)
     VALUES (?, ?, ?, 'studio', 'active', ?, ?, ?)`)
    .run(userId, userId + "@example.com", "sub_" + userId,
      now() + 86400 * 30, now(), now());
}

/* --- extraction + charge math (pure) --- */
test("extractPostText: og description, visible text, login wall", () => {
  assert.equal(extractPostText(CAPTURE_HTML), "just setting up my twttr");
  assert.equal(extractPostText(WALL_HTML), null);
  assert.equal(extractPostText(""), null);
  assert.match(extractPostText(
    "<body><p>This is a longer post body with real content in it.</p></body>"),
    /longer post body/);
});
test("chargeForFetch: included, credit, blocked, admin", () => {
  assert.equal(chargeForFetch({ recoveredInRun: 1, included: 2, balance: 0 }).kind, "included");
  assert.equal(chargeForFetch({ recoveredInRun: 2, included: 2, balance: 5 }).kind, "credit");
  assert.equal(chargeForFetch({ recoveredInRun: 2, included: 2, balance: 0 }).kind, "blocked");
  assert.equal(chargeForFetch({ recoveredInRun: 99999, included: 2, balance: 0, admin: true }).kind, "admin");
});

/* --- seats --- */
test("studio sub owner invites; member gets studio tier; revoke frees", async () => {
  const db = makeDB();
  seedStudioSub(db, "owner1");
  let res = await seats({ request: authReq("owner1", "POST",
    { email: "member1@example.com" }), env: env(db) });
  let data = await res.json();
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.owner.used, 2);
  assert.equal(data.owner.included, 5);
  assert.equal(data.email_sent, false); // no Resend key in test env — honest

  // Member signs in: GET claims, tier resolution grants studio.
  res = await seats({ request: authReq("member1"), env: env(db) });
  data = await res.json();
  assert.equal(data.member.tier, "studio");
  assert.equal(data.member.status, "active");
  const tierInfo = await resolveTier(env(db), authReq("member1"));
  assert.equal(tierInfo.tier, "studio");
  assert.equal(tierInfo.seat, true);

  // Revoke: member drops back to free.
  res = await seats({ request: authReq("owner1", "DELETE",
    { email: "member1@example.com" }), env: env(db) });
  data = await res.json();
  assert.equal(data.revoked, true);
  assert.equal(data.owner.used, 1);
  const after = await resolveTier(env(db), authReq("member1"));
  assert.equal(after.tier, "free");
});

test("seat cap: owner + 4 invitees max; non-studio cannot invite", async () => {
  const db = makeDB();
  seedStudioSub(db, "owner2");
  for (let i = 1; i <= 4; i++) {
    const res = await seats({ request: authReq("owner2", "POST",
      { email: `seat${i}@example.com` }), env: env(db) });
    assert.equal(res.status, 200);
  }
  const fifth = await seats({ request: authReq("owner2", "POST",
    { email: "seat5@example.com" }), env: env(db) });
  assert.equal(fifth.status, 403);
  assert.match((await fifth.json()).error, /All 5 seats/);

  const free = await seats({ request: authReq("freeuser", "POST",
    { email: "x@example.com" }), env: env(db) });
  assert.equal(free.status, 403);
  assert.match((await free.json()).error, /Seats come with Studio/);
});

test("member caps end when owner subscription lapses", async () => {
  const db = makeDB();
  seedStudioSub(db, "owner3");
  await seats({ request: authReq("owner3", "POST",
    { email: "member3@example.com" }), env: env(db) });
  assert.equal((await resolveTier(env(db), authReq("member3"))).tier, "studio");
  db.sqlite.prepare(
    "UPDATE subscriptions SET status='canceled', current_period_end=? WHERE clerk_user_id='owner3'")
    .run(now() - 10);
  assert.equal((await resolveTier(env(db), authReq("member3"))).tier, "free");
});

/* --- replay-text charging --- */
const replayReq = (userId, body, extraHeaders = {}) => new Request(
  "https://deletedproof.pages.dev/api/replay-text", {
    method: "POST",
    headers: { ...(userId ? { Authorization: "Bearer " +
      makeSessionToken({ sid: "sess_" + userId, sub: userId }) } : {}),
      "content-type": "application/json", ...extraHeaders },
    body: JSON.stringify(body),
  });
const coords = { s: "1", ts: "20060321205014",
  u: "https://x.com/jack/status/20" };

test("Free search mode applies its text cap to an admin without losing identity", async () => {
  const db = makeDB();
  db.sqlite.prepare(`INSERT INTO passes
    (clerk_user_id, email, kind, tier, starts_at, expires_at, status, created_at)
    VALUES (?, ?, 'admin_grant', 'studio', ?, ?, 'active', ?)`)
    .run('admin1', 'admin1@example.com', now() - 60, now() + 3600, now());
  const ordinary = await resolveTier(env(db), replayReq('admin1', { ...coords, run_id: 'ordinary' }));
  assert.equal(ordinary.admin, true);
  const limited = await resolveSearchTier(env(db), replayReq('admin1',
    { ...coords, run_id: 'free-admin' }, { 'x-archivecheck-search-mode': 'free' }));
  assert.equal(limited.clerkUserId, 'admin1');
  assert.equal(limited.admin, false);
  for (let i = 0; i < 2; i++) {
    const result = await replayText({ request: replayReq('admin1',
      { ...coords, run_id: 'free-admin' }, { 'x-archivecheck-search-mode': 'free' }), env: env(db) });
    assert.equal(result.status, 200);
    assert.equal((await result.json()).charge, 'included');
  }
  const third = await replayText({ request: replayReq('admin1',
    { ...coords, run_id: 'free-admin' }, { 'x-archivecheck-search-mode': 'free' }), env: env(db) });
  assert.equal(third.status, 402);
});

test("free anonymous: 2 included per run, then 402; no-text free", async () => {
  const db = makeDB();
  for (let i = 1; i <= 2; i++) {
    const res = await replayText({ request: replayReq(null,
      { ...coords, run_id: "run-free" }), env: env(db) });
    const data = await res.json();
    assert.equal(data.recovered, true);
    assert.equal(data.debited, 0);
    assert.equal(data.fetched_in_run, i);
  }
  const third = await replayText({ request: replayReq(null,
    { ...coords, run_id: "run-free" }), env: env(db) });
  assert.equal(third.status, 402);
  assert.equal((await third.json()).recovered, false);

  // Login wall: no text, no slot consumed.
  const wall = await replayText({ request: replayReq(null,
    { ...coords, u: "https://x.com/wall/status/1", run_id: "run-wall" }),
    env: env(db) });
  const wallData = await wall.json();
  assert.equal(wallData.recovered, false);
  assert.equal(wallData.debited, 0);
});

test("past included cap debits 1 credit per text; balance 0 blocks", async () => {
  const db = makeDB();
  // Starter sub (included 100) would need 101 fetches; use free
  // signed-in account (included 2) with 2 credits instead.
  db.sqlite.prepare(
    `INSERT INTO credit_ledger (clerk_user_id, email, delta, kind, ref, created_at)
     VALUES ('buyer1', 'buyer1@example.com', 2, 'topup', 'cs_test', ?)`)
    .run(now());
  const run = { ...coords, run_id: "run-credits" };
  let data;
  for (let i = 0; i < 2; i++) {
    data = await (await replayText({ request: replayReq("buyer1", run),
      env: env(db) })).json();
    assert.equal(data.charge, "included");
  }
  data = await (await replayText({ request: replayReq("buyer1", run),
    env: env(db) })).json();
  assert.equal(data.charge, "credit");
  assert.equal(data.debited, 1);
  assert.equal(data.balance, 1);
  data = await (await replayText({ request: replayReq("buyer1", run),
    env: env(db) })).json();
  assert.equal(data.balance, 0);
  const blocked = await replayText({ request: replayReq("buyer1", run),
    env: env(db) });
  assert.equal(blocked.status, 402);
  const ledger = db.sqlite.prepare(
    "SELECT COALESCE(SUM(delta),0) AS b FROM credit_ledger").get();
  assert.equal(ledger.b, 0); // never below zero, exactly 2 spent
});
