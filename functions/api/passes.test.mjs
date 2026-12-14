/* Node test for trial/sample passes (issue #34):
 * functions/_lib/passes.js, functions/api/trial.js, the webhook
 * pass branch, and pass entitlement in _lib/tier.js.
 * Run:  node functions/api/passes.test.mjs
 * Exit 0 = once-per-account (id + email), expiry, idempotent
 * grant, refund/dispute revoke, trial endpoint auth/suspended/
 * 409, webhook grant/refuse, tier max with pass all behave.
 */
import test from "node:test";
import { makeClerkToken, isJwksUrl, jwksResponse } from "./clerk-jwt-harness.mjs";
import assert from "node:assert/strict";
import {
  PASS_DEFS, PassesTableMissing, activePass, grantPass,
  passEntitlement, passState, revokePassByPaymentIntent, startTrial, grantAdminStudio,
} from "../_lib/passes.js";
import { onRequest as trialEndpoint } from "./trial.js";
import { resolveTier } from "../_lib/tier.js";
import {
  installFetchStub, makeEnv, makeStubDB, postWebhook,
  sessionCompletedEvent,
} from "./stripe-webhook-harness.mjs";

const NOW = 1_800_000_000;
const DAY = 86400;

const clerkToken = (userId = "user_1") => makeClerkToken({ sub: userId });
function stubClerk({ userId = "user_1", email = "a@example.com" } = {}) {
  globalThis.fetch = async (url) => {
    if (isJwksUrl(url)) return jwksResponse();
    if (String(url).includes("/sessions/")) {
      return { ok: true, json: async () => ({ status: "active", user_id: userId }) };
    }
    return { ok: true, json: async () => ({
      primary_email_address_id: "e1",
      email_addresses: [{ id: "e1", email_address: email }] }) };
  };
}
async function callTrial(env, method, token) {
  const req = new Request("https://example.com/api/trial", {
    method,
    headers: token ? { Authorization: "Bearer " + token } : {},
  });
  const res = await trialEndpoint({ request: req, env });
  return { status: res.status, body: await res.json() };
}

test("pass definitions match the #34 spec", () => {
  assert.deepEqual(
    Object.fromEntries(Object.entries(PASS_DEFS).map(([k, d]) =>
      [k, [d.tier, d.durationSeconds / DAY, d.reports, d.oncePerAccount, d.priceCents]])),
    {
      trial: ["starter", 7, 0, true, 0],
      sample: ["starter", 1, 1, true, 50],
      taster: ["starter", 7, 1, true, 100],
      week_pro: ["pro", 7, 1, false, 500],
      admin_grant: ["studio", 36500, 10000, true, 0],
    });
});

test("passEntitlement: window + status, expiry always re-checked", () => {
  const row = { kind: "trial", tier: "starter", status: "active",
    starts_at: NOW, expires_at: NOW + 7 * DAY };
  assert.equal(passEntitlement(row, NOW), "starter");
  assert.equal(passEntitlement(row, NOW + 7 * DAY - 1), "starter");
  assert.equal(passEntitlement(row, NOW + 7 * DAY), null);
  assert.equal(passEntitlement(row, NOW - 1), null);
  assert.equal(passEntitlement({ ...row, status: "revoked" }, NOW), null);
  assert.equal(passEntitlement({ ...row, status: "expired" }, NOW), null);
  assert.equal(passState(row, NOW + 8 * DAY).status, "expired");
  assert.equal(passState({ ...row, status: "revoked" }, NOW).status, "revoked");
});

test("startTrial: once per account ever — by clerk id AND by email", async () => {
  const db = makeStubDB();
  const first = await startTrial(db, { clerkUserId: "user_1", email: "A@Example.com" }, NOW);
  assert.equal(first.ok, true);
  assert.equal(first.pass.tier, "starter");
  assert.equal(first.pass.expires_at, NOW + 7 * DAY);
  assert.equal(first.pass.reports_included, 0);
  assert.equal(first.pass.email, "a@example.com");

  const again = await startTrial(db, { clerkUserId: "user_1", email: "a@example.com" }, NOW + DAY);
  assert.equal(again.ok, false);
  assert.equal(again.reason, "already_used");

  // New account, same email (case-insensitive): refused.
  const sameEmail = await startTrial(db, { clerkUserId: "user_2", email: "a@example.COM" }, NOW + DAY);
  assert.equal(sameEmail.ok, false);

  // Same account, changed email: refused.
  const sameId = await startTrial(db, { clerkUserId: "user_1", email: "other@example.com" }, NOW + DAY);
  assert.equal(sameId.ok, false);

  // A genuinely different person still gets theirs.
  const other = await startTrial(db, { clerkUserId: "user_3", email: "b@example.com" }, NOW);
  assert.equal(other.ok, true);
  assert.equal(db.passes.length, 2);
});

test("startTrial: expired trial still counts as used; missing table throws tagged", async () => {
  const db = makeStubDB();
  await startTrial(db, { clerkUserId: "user_1", email: "a@example.com" }, NOW);
  const after = await startTrial(db, { clerkUserId: "user_1", email: "a@example.com" }, NOW + 30 * DAY);
  assert.equal(after.ok, false);
  assert.equal(await activePass(db, { clerkUserId: "user_1" }, NOW + 30 * DAY), null);

  const noTable = makeStubDB({ passesTable: false });
  await assert.rejects(
    startTrial(noTable, { clerkUserId: "user_1", email: "a@example.com" }, NOW),
    (e) => e instanceof PassesTableMissing);
  assert.equal(await activePass(noTable, { clerkUserId: "user_1" }, NOW), null);
});

test("grantPass: idempotent on session, once-kinds refused, week_pro repeatable", async () => {
  const db = makeStubDB();
  const g1 = await grantPass(db, { kind: "sample", clerkUserId: "user_1",
    email: "a@example.com", sessionId: "cs_1", paymentIntent: "pi_1" }, NOW);
  assert.equal(g1.granted, true);
  assert.equal(g1.pass.expires_at, NOW + DAY);
  assert.equal(g1.pass.reports_included, 1);

  const dup = await grantPass(db, { kind: "sample", clerkUserId: "user_1",
    email: "a@example.com", sessionId: "cs_1", paymentIntent: "pi_1" }, NOW + 60);
  assert.equal(dup.granted, true);
  assert.equal(dup.duplicate, true);
  assert.equal(db.passes.length, 1);

  const second = await grantPass(db, { kind: "sample", clerkUserId: "user_1",
    email: "a@example.com", sessionId: "cs_2", paymentIntent: "pi_2" }, NOW + DAY);
  assert.equal(second.granted, false);
  assert.equal(second.reason, "once_per_account");
  assert.equal(db.passes.length, 1);

  // Guest purchase (email only) blocks a later signed-in rebuy.
  await grantPass(db, { kind: "taster", clerkUserId: null,
    email: "guest@example.com", sessionId: "cs_3", paymentIntent: "pi_3" }, NOW);
  const guestRebuy = await grantPass(db, { kind: "taster", clerkUserId: "user_9",
    email: "Guest@Example.com", sessionId: "cs_4", paymentIntent: "pi_4" }, NOW);
  assert.equal(guestRebuy.granted, false);

  const w1 = await grantPass(db, { kind: "week_pro", clerkUserId: "user_1",
    email: "a@example.com", sessionId: "cs_5", paymentIntent: "pi_5" }, NOW);
  const w2 = await grantPass(db, { kind: "week_pro", clerkUserId: "user_1",
    email: "a@example.com", sessionId: "cs_6", paymentIntent: "pi_6" }, NOW + 7 * DAY);
  assert.equal(w1.granted && w2.granted, true);
  assert.equal(w1.pass.tier, "pro");

  await assert.rejects(
    grantPass(db, { kind: "trial", email: "a@example.com", sessionId: "cs_7" }, NOW),
    /not a paid pass kind/);
});

test("revokePassByPaymentIntent ends the pass; refunded intro still counts", async () => {
  const db = makeStubDB();
  await grantPass(db, { kind: "sample", clerkUserId: "user_1",
    email: "a@example.com", sessionId: "cs_1", paymentIntent: "pi_1" }, NOW);
  assert.equal((await activePass(db, { clerkUserId: "user_1" }, NOW)).kind, "sample");
  const r = await revokePassByPaymentIntent(db, "pi_1");
  assert.equal(r.revoked, 1);
  assert.equal(await activePass(db, { clerkUserId: "user_1" }, NOW), null);
  const rebuy = await grantPass(db, { kind: "sample", clerkUserId: "user_1",
    email: "a@example.com", sessionId: "cs_2", paymentIntent: "pi_2" }, NOW);
  assert.equal(rebuy.granted, false);
});

test("trial endpoint: auth, start, 409 on second, GET state", async () => {
  const db = makeStubDB();
  const env = { DB: db, CLERK_SECRET_KEY: "sk_test" };
  stubClerk();

  const anon = await callTrial(env, "POST", null);
  assert.equal(anon.status, 401);

  const started = await callTrial(env, "POST", clerkToken());
  assert.equal(started.status, 200);
  assert.equal(started.body.ok, true);
  assert.equal(started.body.pass.kind, "trial");
  assert.equal(started.body.pass.tier, "starter");
  assert.equal(started.body.pass.status, "active");
  assert.equal(started.body.trial_available, false);

  const second = await callTrial(env, "POST", clerkToken());
  assert.equal(second.status, 409);
  assert.match(second.body.error, /already had its free trial/);

  const state = await callTrial(env, "GET", clerkToken());
  assert.equal(state.status, 200);
  assert.equal(state.body.pass.kind, "trial");
  assert.equal(state.body.trial_available, false);
});

test("trial endpoint: suspended 403, missing table 503 on POST", async () => {
  const db = makeStubDB();
  db.usersByClerk.set("user_1", { clerk_user_id: "user_1",
    email: "a@example.com", tier: "free", status: "suspended" });
  stubClerk();
  const suspended = await callTrial(
    { DB: db, CLERK_SECRET_KEY: "sk_test" }, "POST", clerkToken());
  assert.equal(suspended.status, 403);
  assert.match(suspended.body.error, /account suspended/);

  const noTable = makeStubDB({ passesTable: false });
  const res = await callTrial(
    { DB: noTable, CLERK_SECRET_KEY: "sk_test" }, "POST", clerkToken());
  assert.equal(res.status, 503);
  assert.match(res.body.error, /0007_trial_passes/);
  const get = await callTrial(
    { DB: noTable, CLERK_SECRET_KEY: "sk_test" }, "GET", clerkToken());
  assert.equal(get.status, 200);
  assert.equal(get.body.pass, null);
});

test("webhook: pass checkout grants (no licence), rebuy refused, refund revokes", async () => {
  const db = makeStubDB();
  const fetchCalls = [];
  installFetchStub(fetchCalls);
  const env = makeEnv(db, fetchCalls);
  const passEvent = (eventId, sessionId, pi) => sessionCompletedEvent(eventId, sessionId, {
    payment_intent: pi,
    client_reference_id: "user_1",
    metadata: { kind: "sample", tier: "starter", product: "archivecheck" },
  });

  const bought = await postWebhook(env, passEvent("evt_p1", "cs_p1", "pi_p1"));
  assert.equal(bought.status, 200);
  assert.equal(bought.body.pass, true);
  assert.equal(bought.body.kind, "sample");
  assert.equal(bought.body.tier, "starter");
  assert.equal(bought.body.reports_included, 1);
  assert.equal(db.licences.size, 0); // no key minted for a pass
  assert.equal(db.passes.length, 1);
  assert.equal(db.passes[0].clerk_user_id, "user_1");

  // Same event redelivered: duplicate, still one row.
  const redelivered = await postWebhook(env, passEvent("evt_p1", "cs_p1", "pi_p1"));
  assert.equal(redelivered.body.duplicate, true);
  assert.equal(db.passes.length, 1);

  // Second Sample purchase: charged but refused, flagged for refund.
  const rebuy = await postWebhook(env, passEvent("evt_p2", "cs_p2", "pi_p2"));
  assert.equal(rebuy.status, 200);
  assert.equal(rebuy.body.pass, false);
  assert.equal(rebuy.body.refused, "once_per_account");
  assert.match(rebuy.body.note, /refund this charge manually/);
  assert.equal(db.passes.length, 1);

  // Refund revokes the pass.
  const refund = await postWebhook(env, {
    id: "evt_p3", type: "charge.refunded",
    data: { object: { payment_intent: "pi_p1" } },
  });
  assert.equal(refund.status, 200);
  assert.equal(refund.body.passes_revoked, 1);
  assert.equal(db.passes[0].status, "revoked");

  // Week Pro via guest checkout: held by email.
  const week = await postWebhook(env, sessionCompletedEvent("evt_p4", "cs_p4", {
    payment_intent: "pi_p4",
    metadata: { kind: "week_pro", tier: "pro", product: "archivecheck" },
  }));
  assert.equal(week.body.pass, true);
  assert.equal(week.body.tier, "pro");
  assert.equal(week.body.claimed, false);

  // Dispute revokes it too.
  const dispute = await postWebhook(env, {
    id: "evt_p5", type: "charge.dispute.created",
    data: { object: { payment_intent: "pi_p4", charge: "ch_p4" } },
  });
  assert.equal(dispute.body.passes_revoked, 1);
});

test("webhook: missing passes table on grant is 500 (Stripe retries)", async () => {
  const db = makeStubDB({ passesTable: false });
  const fetchCalls = [];
  installFetchStub(fetchCalls);
  const env = makeEnv(db, fetchCalls);
  const res = await postWebhook(env, sessionCompletedEvent("evt_p9", "cs_p9", {
    metadata: { kind: "taster", tier: "starter", product: "archivecheck" },
  }));
  assert.equal(res.status, 500);
  assert.match(res.body.error, /0007_trial_passes/);
  assert.equal(db.events.has("evt_p9"), false); // not recorded: retry lands it
});

test("tier resolution: active pass lifts Clerk tier, expired does not", async () => {
  const db = makeStubDB();
  stubClerk();
  const now = Math.floor(Date.now() / 1000);
  await grantPass(db, { kind: "week_pro", clerkUserId: "user_1",
    email: "a@example.com", sessionId: "cs_t1", paymentIntent: "pi_t1" }, now);
  const env = { CLERK_SECRET_KEY: "sk_test", DB: db };
  const req = new Request("https://example.com/api/cdx?url=x",
    { headers: { Authorization: "Bearer " + clerkToken() } });
  const info = await resolveTier(env, req);
  assert.equal(info.tier, "pro");
  assert.equal(info.caps.archive_limit, 2500);

  // Expire it: back to free (no licence, no subscription).
  db.passes[0].expires_at = now - 1;
  const lapsed = await resolveTier(env, req);
  assert.equal(lapsed.tier, "free");
});

test("admin grant: studio, idempotent", async () => {
  const db = makeStubDB();
  const a = await grantAdminStudio(db, { clerkUserId: "user_admin", email: "clumsysmurf30@gmail.com" }, NOW);
  assert.equal(a.pass.tier, "studio");
  assert.equal(passEntitlement(a.pass, NOW + 10 * 365 * DAY), "studio");
  const b = await grantAdminStudio(db, { clerkUserId: "user_admin", email: "clumsysmurf30@gmail.com" }, NOW);
  assert.equal(b.duplicate, true);
});
