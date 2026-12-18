/* Node test for functions/_lib/tier.js — no dependencies, no
 * network (Clerk fetch stubbed, D1 faked).
 *
 * Run:  node functions/_lib/tier.test.mjs
 * Exit 0 = CAPS match pricing.yaml, anonymous resolves free, a valid
 * licence key resolves its tier, suspended/revoked licences drop to
 * free with a flag, Clerk session resolves the users-table tier,
 * missing D1/tables never throw, gates and CORS behave.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac, createHash } from "node:crypto";
import {
  CAPS, resolveTier, resolveSearchTier, tierGate, clampLimit, clampFromDate, corsOrigin,
} from "./tier.js";
import { makeClerkToken, isJwksUrl, jwksResponse } from "../api/clerk-jwt-harness.mjs";

const SECRET = "test-secret";
function dp1(tier) {
  const r = "ABCDEFGHIJKLMNOP";
  const c = createHmac("sha256", SECRET)
    .update("DP1:" + tier.toUpperCase() + ":" + r).digest("hex").slice(0, 8);
  return "DP1-" + tier.toUpperCase() + "-" + r + "-" + c;
}
const sha256 = (s) => createHash("sha256").update(s).digest("hex");

// Minimal fake D1: prepare(sql).bind(...).first() over in-memory rows.
function fakeDb({ licences = {}, users = {}, fail = false } = {}) {
  return {
    prepare(sql) {
      return {
        async run() { if (fail) throw new Error("no such table"); },
        bind(...args) {
          return {
            async first() {
              if (fail) throw new Error("no such table");
              if (sql.includes("FROM licences")) return licences[args[0]] || null;
              if (sql.includes("FROM users")) return users[args[0]] || null;
              return null;
            },
            async run() { if (fail) throw new Error("no such table"); },
          };
        },
      };
    },
  };
}

function req(url, headers) {
  return new Request(url || "https://example.com/api/cdx?url=x",
    { headers: headers || {} });
}

test("CAPS match pricing.yaml (source of truth)", () => {
  const yaml = readFileSync(new URL("../../pricing.yaml", import.meta.url),
    "utf8").split("\ntiers:")[1];
  for (const tier of ["free", "starter", "pro", "studio"]) {
    const block = yaml.split("\n  " + tier + ":")[1];
    assert.ok(block, tier + " block in pricing.yaml");
    for (const cap of ["archive_limit", "find_networks", "batch_targets",
                       "fetch_text", "evidence_reports", "seats"]) {
      const m = block.match(new RegExp(cap + ":\\s*(\\d+)"));
      assert.ok(m, tier + "." + cap + " in pricing.yaml");
      assert.equal(CAPS[tier][cap], Number(m[1]), tier + "." + cap);
    }
  }
});

test("anonymous resolves free, source anonymous", async () => {
  const info = await resolveTier({}, req());
  assert.equal(info.tier, "free");
  assert.equal(info.source, "anonymous");
  assert.equal(info.caps.archive_limit, 10);
});

test("valid licence key (header and query) resolves its tier", async () => {
  const env = { LICENCE_SECRET: SECRET };
  const byHeader = await resolveTier(env,
    req(undefined, { "x-licence-key": dp1("pro") }));
  assert.equal(byHeader.tier, "pro");
  assert.equal(byHeader.source, "licence");
  assert.equal(byHeader.caps.archive_limit, 2500);
  const byQuery = await resolveTier(env,
    req("https://example.com/api/cdx?url=x&licence_key=" + dp1("starter")));
  assert.equal(byQuery.tier, "starter");
});

test("invalid key falls back to free with a flag, never throws", async () => {
  const info = await resolveTier({ LICENCE_SECRET: SECRET },
    req(undefined, { "x-licence-key": "DP1-PRO-AAAAAAAAAAAAAAAA-00000000" }));
  assert.equal(info.tier, "free");
  assert.equal(info.flag, "licence_invalid");
});

test("suspended/revoked licence drops to free with a flag", async () => {
  const key = dp1("studio");
  for (const status of ["suspended", "revoked", "refunded"]) {
    const env = { LICENCE_SECRET: SECRET,
      DB: fakeDb({ licences: { [sha256(key)]: { tier: "studio", status } } }) };
    const info = await resolveTier(env, req(undefined, { "x-licence-key": key }));
    assert.equal(info.tier, "free", status);
    assert.equal(info.flag, "licence_" + status);
  }
});

test("active D1 row is the authority over the signed tier", async () => {
  const key = dp1("starter");
  const env = { LICENCE_SECRET: SECRET,
    DB: fakeDb({ licences: { [sha256(key)]: { tier: "pro", status: "active" } } }) };
  const info = await resolveTier(env, req(undefined, { "x-licence-key": key }));
  assert.equal(info.tier, "pro");
  assert.equal(info.licenceKeyHash, sha256(key));
});

test("missing D1 / failing D1 never throws", async () => {
  const key = dp1("pro");
  const noDb = await resolveTier({ LICENCE_SECRET: SECRET },
    req(undefined, { "x-licence-key": key }));
  assert.equal(noDb.tier, "pro"); // signature wins, revocation unknown
  const badDb = await resolveTier(
    { LICENCE_SECRET: SECRET, DB: fakeDb({ fail: true }) },
    req(undefined, { "x-licence-key": key }));
  assert.equal(badDb.tier, "pro");
});

test("Clerk session resolves users-table tier; suspended licence drops it", async () => {
  const token = makeClerkToken({ sub: "user_1" });
  globalThis.fetch = async (url) => {
    if (isJwksUrl(url)) return jwksResponse();
    if (String(url).includes("/sessions/")) {
      return { ok: true, json: async () => ({ status: "active", user_id: "user_1" }) };
    }
    return { ok: true, json: async () => ({
      primary_email_address_id: "e1",
      email_addresses: [{ id: "e1", email_address: "a@example.com" }] }) };
  };
  const headers = { Authorization: "Bearer " + token };
  const env = { CLERK_SECRET_KEY: "sk_test",
    DB: fakeDb({ users: { user_1: { tier: "starter", licence_key_hash: null } } }) };
  const info = await resolveTier(env, req(undefined, headers));
  assert.equal(info.tier, "starter");
  assert.equal(info.source, "clerk");
  const freeMode = await resolveSearchTier(env, req(undefined, {
    ...headers, "x-archivecheck-search-mode": "free",
  }));
  assert.equal(freeMode.tier, "free");
  assert.equal(freeMode.caps.find_networks, CAPS.free.find_networks);
  assert.equal(freeMode.clerkUserId, "user_1");

  const hash = sha256(dp1("starter"));
  const env2 = { CLERK_SECRET_KEY: "sk_test",
    DB: fakeDb({
      users: { user_1: { tier: "starter", licence_key_hash: hash } },
      licences: { [hash]: { tier: "starter", status: "suspended" } } }) };
  const dropped = await resolveTier(env2, req(undefined, headers));
  assert.equal(dropped.tier, "free");
  assert.equal(dropped.flag, "licence_suspended");
});

test("tierGate: keyword needs pro, deleted_diff needs starter", () => {
  const free = { tier: "free", caps: CAPS.free, source: "anonymous" };
  const gate = tierGate(free, "keyword_search", "Keyword search");
  assert.equal(gate.status, 403);
  assert.equal(gate.body.required_tier, "pro");
  assert.equal(tierGate({ tier: "pro" }, "keyword_search", "Keyword search"), null);
  assert.equal(tierGate({ tier: "starter" }, "deleted_diff", "Deleted diff"), null);
  assert.ok(tierGate(free, "deleted_diff", "Deleted diff"));
});

test("clampLimit: cap, default, malformed", () => {
  assert.equal(clampLimit("5000", CAPS.free), 10);
  assert.equal(clampLimit("5000", CAPS.pro), 2500);
  assert.equal(clampLimit("10", CAPS.free), 10);
  assert.equal(clampLimit(null, CAPS.free), 10);
  assert.equal(clampLimit(null, CAPS.pro), 50);
  assert.equal(clampLimit("abc", CAPS.free), null);
  assert.equal(clampLimit("0", CAPS.free), null);
  assert.equal(clampLimit("-5", CAPS.free), null);
});

test("corsOrigin: our hosts only", () => {
  const withOrigin = (o) => req(undefined, { Origin: o });
  assert.equal(corsOrigin(withOrigin("https://deletedproof.northforgelabs.dev")),
    "https://deletedproof.northforgelabs.dev");
  assert.ok(corsOrigin(withOrigin("https://app.deletedproof.northforgelabs.dev")));
  assert.ok(corsOrigin(withOrigin("https://develop.deletedproof.pages.dev")));
  assert.ok(corsOrigin(withOrigin("http://localhost:8902")));
  assert.equal(corsOrigin(withOrigin("https://evil.example.com")), null);
  assert.equal(corsOrigin(withOrigin("https://deletedproof.northforgelabs.dev.evil.com")), null);
  assert.equal(corsOrigin(req()), null);
});

test("clampFromDate: free last 2 years, paid all-time", () => {
  const now = "2026-12-11T00:00:00Z";
  assert.equal(clampFromDate("free", "", now), "20241211");
  assert.equal(clampFromDate("free", "20130101", now), "20241211");
  assert.equal(clampFromDate("free", "20260101", now), "20260101");
  assert.equal(clampFromDate("starter", "20130101", now), "20130101");
  assert.equal(clampFromDate("pro", "", now), "");
});


test("free search mode restricts a paid licence without altering identity", async () => {
  const key = dp1("pro");
  const hash = sha256(key);
  const env = { LICENCE_SECRET: SECRET, DB: fakeDb({ licences: { [hash]: { tier: "pro", status: "active" } } }) };
  const ordinary = await resolveSearchTier(env, req(undefined, { "x-licence-key": key }));
  const limited = await resolveSearchTier(env, req(undefined, { "x-licence-key": key, "x-archivecheck-search-mode": "free" }));
  assert.equal(ordinary.tier, "pro");
  assert.equal(limited.tier, "free");
  assert.equal(limited.caps.archive_limit, CAPS.free.archive_limit);
  assert.equal(limited.licenceKeyHash, ordinary.licenceKeyHash);
});

test("search session applies Free limits only when requested", async () => {
  const { onRequest } = await import("../api/search-session.js");
  const key = dp1("pro");
  const env = { LICENCE_SECRET: SECRET, DB: fakeDb() };
  async function create(mode) {
    const headers = { "x-licence-key": key };
    if (mode) headers["x-archivecheck-search-mode"] = mode;
    const request = new Request("https://example.com/api/search-session", { method: "POST", headers });
    const response = await onRequest({ request, env });
    assert.equal(response.status, 200);
    return response.json();
  }
  const paid = await create();
  const free = await create("free");
  assert.equal(paid.tier, "pro");
  assert.equal(paid.caps.find_networks, CAPS.pro.find_networks);
  assert.equal(free.tier, "free");
  assert.equal(free.caps.find_networks, CAPS.free.find_networks);
  assert.equal(free.caps.archive_limit, CAPS.free.archive_limit);
});
