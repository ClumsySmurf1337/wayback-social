/* Node test for functions/_lib/rate-limit.js — fake D1, no network.
 *
 * Run:  node functions/_lib/rate-limit.test.mjs
 * Exit 0 = hourly buckets count per hashed IP / licence, over-limit
 * answers 429 with a retry hint, missing/failing D1 never blocks,
 * old buckets prune, raw IPs are never stored.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  checkRateLimit, limitFor, bucketKeys, RATE_LIMITS_PER_HOUR,
} from "./rate-limit.js";

// Fake D1 implementing just the SQL rate-limit.js issues.
function fakeDb({ fail = false } = {}) {
  const rows = new Map(); // "bucket|window" -> count
  return {
    rows,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (fail) throw new Error("no such table: rate_limit_buckets");
              const k = args[0] + "|" + args[1];
              const count = (rows.get(k) || 0) + 1;
              rows.set(k, count);
              return { count };
            },
            async run() {
              if (fail) throw new Error("no such table: rate_limit_buckets");
              for (const k of [...rows.keys()]) {
                if (Number(k.split("|")[1]) < args[0]) rows.delete(k);
              }
            },
          };
        },
      };
    },
  };
}

const NOW = Date.UTC(2026, 11, 11, 12, 30, 0);
const anon = { tier: "free", source: "anonymous" };
const ipReq = (ip) => new Request("https://example.com/api/cdx?url=x",
  { headers: ip ? { "cf-connecting-ip": ip } : {} });

test("limitFor: anonymous 600 (two broad searches, #123), tiers scale", () => {
  assert.equal(limitFor(anon), 600);
  assert.equal(limitFor({ tier: "free", source: "licence" }), 1200);
  assert.equal(limitFor({ tier: "starter", source: "licence" }), 3000);
  assert.equal(limitFor({ tier: "pro", source: "clerk" }), 10000);
  assert.equal(limitFor({ tier: "studio", source: "licence" }), 30000);
});

test("bucketKeys hash the IP, never store it raw", async () => {
  const keys = await bucketKeys(ipReq("203.0.113.7"),
    { licenceKeyHash: "abc123" });
  assert.equal(keys.length, 2);
  assert.ok(keys[0].startsWith("ip:"));
  assert.ok(!keys[0].includes("203.0.113.7"));
  assert.equal(keys[1], "lic:abc123");
  assert.deepEqual(await bucketKeys(ipReq(null), anon), []);
});

test("under limit passes, over limit 429s with retry hint", async () => {
  const db = fakeDb();
  const env = { DB: db };
  // Seed the bucket to the anonymous limit.
  const [ipKey] = await bucketKeys(ipReq("203.0.113.7"), anon);
  const windowStart = Math.floor(NOW / 3600000) * 3600;
  db.rows.set(ipKey + "|" + windowStart, RATE_LIMITS_PER_HOUR.anonymous);
  const denied = await checkRateLimit(env, ipReq("203.0.113.7"), anon, NOW);
  assert.equal(denied.status, 429);
  assert.equal(denied.body.limit_per_hour, 600);
  assert.equal(denied.body.tier, "free");
  assert.ok(denied.body.retry_after_seconds > 0);
  assert.equal(denied.headers["Retry-After"],
    String(denied.body.retry_after_seconds));
  // A different IP is unaffected.
  assert.equal(await checkRateLimit(env, ipReq("198.51.100.9"), anon, NOW),
    null);
});

test("licence bucket limits independently of IP", async () => {
  const db = fakeDb();
  const env = { DB: db };
  const info = { tier: "starter", source: "licence", licenceKeyHash: "h1" };
  const windowStart = Math.floor(NOW / 3600000) * 3600;
  db.rows.set("lic:h1|" + windowStart, RATE_LIMITS_PER_HOUR.starter);
  const denied = await checkRateLimit(env, ipReq("203.0.113.7"), info, NOW);
  assert.equal(denied.status, 429);
  assert.equal(denied.body.limit_per_hour, 3000);
});

test("missing or failing D1 never blocks", async () => {
  assert.equal(await checkRateLimit({}, ipReq("203.0.113.7"), anon, NOW), null);
  assert.equal(await checkRateLimit(null, ipReq("203.0.113.7"), anon, NOW), null);
  assert.equal(await checkRateLimit({ DB: fakeDb({ fail: true }) },
    ipReq("203.0.113.7"), anon, NOW), null);
});

test("old buckets prune when a fresh bucket is created", async () => {
  const db = fakeDb();
  const windowStart = Math.floor(NOW / 3600000) * 3600;
  db.rows.set("ip:old|" + (windowStart - 5 * 3600), 999);
  await checkRateLimit({ DB: db }, ipReq("203.0.113.7"), anon, NOW);
  assert.ok(![...db.rows.keys()].some((k) => k.startsWith("ip:old|")));
});
