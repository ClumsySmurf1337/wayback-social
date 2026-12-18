// Track A bug hunt 2026-12-17: edge-case regressions (backend).
// Run: node --test functions/api/tracka-edge-20261217.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

import { clampFromDate, clampLimit, CAPS, corsOrigin, searchCacheControl } from "../_lib/tier.js";
import { isUserSuspended, suspendUser } from "../_lib/suspension.js";
import { seatMembership } from "../_lib/seats.js";
import { parseTimemap } from "./memgator.js";
import { parseSearchPage } from "./ghostarchive.js";
import { parseIndexJsonl } from "./commoncrawl.js";
import { upstreamFor, onRequest as snapshot } from "./snapshot.js";
import { onRequest as liveCheck } from "./live-check.js";
import { clerkUserIdFromSession, reportsAllowance, effectiveTier } from "../_lib/subscription.js";
import { grantPass } from "../_lib/passes.js";
import { creditBalance } from "../_lib/credits.js";
import { onRequest as config } from "./config.js";
import { onRequest as middleware } from "../_middleware.js";
import { onRequest as cdx } from "./cdx.js";
import { onRequest as searchSession } from "./search-session.js";
import { sendLicenceEmail } from "../_lib/licence-email.js";
import { passRevoke, launchStatus } from "../_lib/admin-ops.js";
import { bucketKeys } from "../_lib/rate-limit.js";
import { mintKey, keyHash } from "../_lib/dp2.js";
import { PRIVATE_PEM, PUBLIC_SPKI_B64 } from "./stripe-webhook-harness.mjs";

function makeDB(schema) {
  const sqlite = new DatabaseSync(":memory:");
  if (schema) sqlite.exec(schema);
  return {
    sqlite,
    prepare(sql) {
      return {
        bind: (...args) => ({
          run: async () => {
            const r = sqlite.prepare(sql).run(...args);
            return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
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
const NOW = Math.floor(Date.now() / 1000);

test("suspension: email match is case-insensitive both ways", async () => {
  const db = makeDB(`CREATE TABLE users (clerk_user_id TEXT PRIMARY KEY, email TEXT,
    licence_key_hash TEXT, tier TEXT DEFAULT 'free', status TEXT DEFAULT 'active',
    suspended_at INTEGER, suspension_reason TEXT, created_at INTEGER, updated_at INTEGER);
    CREATE TABLE admin_audit_log (action TEXT, target_type TEXT, target_id TEXT, reason TEXT, created_at INTEGER);`);
  db.sqlite.prepare("INSERT INTO users VALUES ('user_1','Buyer@Example.com',NULL,'free','active',NULL,NULL,1,1)").run();
  await suspendUser(db, { email: "buyer@example.com", reason: "test" });
  assert.equal(await isUserSuspended(db, { email: "BUYER@example.com" }), true);
  assert.equal(db.sqlite.prepare("SELECT status FROM users WHERE clerk_user_id='user_1'").get().status, "suspended");
});

test("seats: a lapsed first invite does not mask a later live invite", async () => {
  const db = makeDB(`CREATE TABLE users (clerk_user_id TEXT PRIMARY KEY, email TEXT, licence_key_hash TEXT, tier TEXT, status TEXT DEFAULT 'active');
    CREATE TABLE licences (key_hash TEXT PRIMARY KEY, tier TEXT, status TEXT, email TEXT);
    CREATE TABLE subscriptions (id INTEGER PRIMARY KEY, clerk_user_id TEXT, email TEXT, stripe_customer_id TEXT,
      stripe_subscription_id TEXT, stripe_price_id TEXT, tier TEXT, billing_period TEXT, status TEXT,
      current_period_end INTEGER, cancel_at_period_end INTEGER DEFAULT 0, grace_until INTEGER,
      reports_used_period INTEGER DEFAULT 0, reports_period_start INTEGER, created_at INTEGER, updated_at INTEGER);`);
  // owner A: no studio. owner B: studio sub. Invitee invited by A first, then B.
  db.sqlite.prepare(`INSERT INTO subscriptions (clerk_user_id,email,stripe_subscription_id,tier,status,current_period_end,created_at,updated_at)
    VALUES ('user_b','b@example.com','sub_b','studio','active',?,?,?)`).run(NOW + 86400, NOW, NOW);
  const { ensureSeatTable } = await import("../_lib/seats.js");
  await ensureSeatTable(db);
  db.sqlite.prepare("INSERT INTO seat_invites (owner_clerk_id,owner_email,invitee_email,status,created_at) VALUES ('user_a','a@example.com','guest@example.com','pending',1)").run();
  db.sqlite.prepare("INSERT INTO seat_invites (owner_clerk_id,owner_email,invitee_email,status,created_at) VALUES ('user_b','b@example.com','guest@example.com','pending',2)").run();
  const member = await seatMembership(db, { clerkUserId: "user_guest", email: "guest@example.com" });
  assert.equal(member?.tier, "studio");
  assert.equal(member?.owner_email, "b@example.com");
});

test("date ranges: 14-digit from/to include the boundary day; Feb 29 clamp", () => {
  const rows = parseTimemap({ mementos: { list: [{ uri: "https://archive.md/x", datetime: "2024-05-16T03:25:36Z" }] } },
    "https://x.com/a/status/1", "20240516000000", "20240516235959");
  assert.equal(rows.length, 1);
  const ghost = parseSearchPage('<a href="/archive/ABC123">https://x.com/a/status/1</a></td><td>Thu, 16 May 2024 03:25:36 GMT',
    "20240516000000", "20240516235959");
  assert.equal(ghost.length, 1);
  const cc = parseIndexJsonl(JSON.stringify({ url: "x.com/a", timestamp: "20240516032536", status: "200" }),
    "CC-MAIN-2026-47", "20240516000000", "20240516235959");
  assert.equal(cc.length, 1);
  assert.equal(clampFromDate("free", "", new Date("2028-02-29T00:00:00Z")), "20260228");
  assert.equal(clampLimit("0x10", CAPS.pro), null);
  assert.equal(clampLimit("1e3", CAPS.pro), null);
});

test("snapshot: credentials / bad crawl rejected; redirect off-allowlist and upstream 404 are not 200", async () => {
  assert.equal(upstreamFor("5", "", "", "https://user:pass@archive.org/web/2020/https://x.com/a"), null);
  assert.equal(upstreamFor("4", "20260101000000", "https://x.com/a", "not a crawl!"), null);
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(null, { status: 302, headers: { location: "https://169.254.169.254/latest/meta-data" } });
  };
  let res = await snapshot({ request: new Request("https://archivecheck.northforgelabs.dev/api/snapshot?s=5&x=" +
    encodeURIComponent("https://archive.md/20200101000000/https://x.com/a")), env: {} });
  assert.equal(res.status, 502);
  assert.equal(calls.length, 1); // never fetched the redirect target
  globalThis.fetch = async () => new Response("<html><body>not archived</body></html>",
    { status: 404, headers: { "content-type": "text/html" } });
  res = await snapshot({ request: new Request("https://archivecheck.northforgelabs.dev/api/snapshot?s=1&ts=20200101000000&u=" +
    encodeURIComponent("https://x.com/a/status/1")), env: {} });
  assert.equal(res.status, 404);
  assert.match(res.headers.get("cache-control") || "", /no-store/);
});

test("live-check: private/metadata targets are unknown and never fetched", async () => {
  let fetched = 0;
  globalThis.fetch = async () => { fetched++; return new Response(null, { status: 200 }); };
  const db = makeDB(`CREATE TABLE licences (key_hash TEXT PRIMARY KEY, tier TEXT, status TEXT, email TEXT);
    CREATE TABLE users (clerk_user_id TEXT PRIMARY KEY, email TEXT, licence_key_hash TEXT, tier TEXT, status TEXT DEFAULT 'active');`);
  const key = mintKey("starter", PRIVATE_PEM);
  db.sqlite.prepare("INSERT INTO licences VALUES (?,?,?,?)")
    .run(await keyHash(key), "starter", "active", "a@example.com");
  const res = await liveCheck({ request: new Request("https://example.com/api/live-check", {
    method: "POST", headers: { "content-type": "application/json", "x-licence-key": key },
    body: JSON.stringify({ urls: ["http://169.254.169.254/latest/meta-data",
      "https://x.com/a/status/1"] }) }),
    env: { DB: db, LICENCE_ED25519_PUBLIC_KEY: PUBLIC_SPKI_B64 } });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.results[0].live_verdict, "unknown");
  assert.equal(fetched, 1); // only the public URL was fetched
});

test("billing identity: client_reference_id alone never links an account", () => {
  assert.equal(clerkUserIdFromSession({ client_reference_id: "user_victim" }), null);
  assert.equal(clerkUserIdFromSession({ metadata: { clerk_user_id: "user_buyer" },
    client_reference_id: "user_victim" }), "user_buyer");
});

test("allowance/orphans/empty-email guards", async () => {
  assert.deepEqual(reportsAllowance({ tier: "studio", reports_period_start: "junk", reports_used_period: 3 }, NOW),
    { included: 10, used: 3, remaining: 7, periodStart: null });
  const db = makeDB(`CREATE TABLE passes (id INTEGER PRIMARY KEY, clerk_user_id TEXT, email TEXT, kind TEXT, tier TEXT,
      starts_at INTEGER, expires_at INTEGER, reports_included INTEGER, reports_used INTEGER,
      stripe_session_id TEXT, stripe_payment_intent TEXT, status TEXT, created_at INTEGER);
    CREATE TABLE subscriptions (id INTEGER PRIMARY KEY, clerk_user_id TEXT, email TEXT, stripe_customer_id TEXT,
      stripe_subscription_id TEXT, stripe_price_id TEXT, tier TEXT, billing_period TEXT, status TEXT,
      current_period_end INTEGER, cancel_at_period_end INTEGER, grace_until INTEGER,
      reports_used_period INTEGER, reports_period_start INTEGER, created_at INTEGER, updated_at INTEGER);
    CREATE TABLE credit_ledger (id INTEGER PRIMARY KEY, clerk_user_id TEXT, email TEXT, delta INTEGER, kind TEXT, ref TEXT);`);
  await assert.rejects(() => grantPass(db, { kind: "week_pro", sessionId: "cs_orphan" }), /no account|email/i);
  db.sqlite.prepare(`INSERT INTO subscriptions (clerk_user_id,email,stripe_subscription_id,tier,status,current_period_end)
    VALUES (NULL,'','sub_empty','studio','active',?)`).run(NOW + 86400);
  assert.equal((await effectiveTier(db, { clerkUserId: "user_x", email: "", licenceTier: "free", now: NOW })).tier, "free");
  db.sqlite.prepare("INSERT INTO credit_ledger (clerk_user_id,email,delta,kind,ref) VALUES (NULL,'',500,'topup','cs_empty')").run();
  assert.equal(await creditBalance(db, "user_x", ""), 0);
  db.sqlite.prepare("INSERT INTO passes (clerk_user_id,email,kind,tier,starts_at,expires_at,reports_included,reports_used,status,created_at) VALUES ('user_y','','week_pro','pro',0,9999999999,1,0,'active',0)").run();
  const revoked = await passRevoke(db, { clerkUserId: "user_z", email: null, kind: null });
  assert.equal(revoked.revoked, 0);
});

test("launch_status: missing subscriptions table still counts licences", async () => {
  const db = makeDB("CREATE TABLE licences (email TEXT); INSERT INTO licences VALUES ('a@example.com'),('A@example.com'),('b@example.com');");
  const out = await launchStatus(db, {});
  assert.equal(out.buyers, 2);
});

test("config/middleware/cdx/search-session hardening", async () => {
  let res = await config({ request: new Request("https://example.com/api/config"),
    env: { CLERK_PUBLISHABLE_KEY: "sk_live_should_never_ship", TURNSTILE_SITE_KEY: "0xabc" } });
  let body = await res.json();
  assert.equal(body.clerk.publishable_key, null);
  assert.equal(body.clerk.enabled, false);

  res = await middleware({ request: new Request("https://app.deletedproof.northforgelabs.dev:8443/dashboard?x=1"),
    env: {}, next: async () => new Response("ok") });
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("location"), "https://deletedproof.northforgelabs.dev/dashboard?x=1");

  globalThis.fetch = async () => new Response("<html>blocked by upstream</html>",
    { status: 403, headers: { "content-type": "text/html" } });
  res = await cdx({ request: new Request("https://example.com/api/cdx?url=" + encodeURIComponent("x.com/a/status/*")),
    env: { CDX_RETRY_BASE_MS: "1" } });
  assert.equal(res.status, 502);
  assert.match(res.headers.get("content-type") || "", /application\/json/);
  assert.doesNotMatch(await res.text(), /blocked by upstream/);

  res = await searchSession({ request: new Request("https://example.com/api/search-session", { method: "POST" }), env: {} });
  assert.equal(res.status, 503);
});

test("licence email: a thrown Resend fetch is sent:false, never a throw", async () => {
  globalThis.fetch = async () => { throw new Error("network down"); };
  const out = await sendLicenceEmail({ RESEND_API_KEY: "re_test" },
    { email: "a@example.com", tier: "pro", key: "DP2-PRO-AAAAAAAAAAAAAAAA-x", appUrl: "https://archivecheck.northforgelabs.dev" });
  assert.equal(out.sent, false);
});

test("cors/cache/rate-limit identity edges", async () => {
  const req = (headers, url = "https://example.com/api/cdx") =>
    new Request(url, { headers });
  assert.equal(corsOrigin(req({ Origin: "https://user:pass@archivecheck.northforgelabs.dev" })), null);
  assert.equal(corsOrigin(req({ Origin: "https://archivecheck.northforgelabs.dev" })),
    "https://archivecheck.northforgelabs.dev");
  assert.equal(searchCacheControl(req({}, "https://example.com/api/cdx?licence_key=DP2-X"), true), "no-store");
  const keys = await bucketKeys(req({ "x-forwarded-for": "1.2.3.4" }), { source: "anonymous" });
  assert.deepEqual(keys, []); // spoofable header alone creates no bucket
});
