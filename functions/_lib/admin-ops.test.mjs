// Run: node --test functions/_lib/admin-ops.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { creditAdjust, passRevoke, setBillingPaused } from "./admin-ops.js";

function fakeDb() {
  const state = { credits: [], passesRevoked: 0, audit: [] };
  return { state, prepare(sql) {
    const s = sql.replace(/\s+/g, " ");
    return { bind(...args) { return {
      async first() {
        if (s.includes("FROM users")) return { clerk_user_id: "user_1" };
        if (s.includes("SUM(delta)")) {
          return { balance: state.credits.reduce((n, c) => n + c.delta, 0) };
        }
        return null;
      },
      async all() {
        if (s.includes("FROM subscriptions")) {
          return { results: [{ stripe_subscription_id: "sub_1" },
            { stripe_subscription_id: "sub_2" }] };
        }
        return { results: [] };
      },
      async run() {
        if (s.startsWith("INSERT OR IGNORE INTO credit_ledger")) {
          const ref = args[4];
          if (state.credits.some((c) => c.ref === ref)) {
            return { meta: { changes: 0 } };
          }
          state.credits.push({ delta: args[2], ref });
          return { meta: { changes: 1 } };
        }
        if (s.startsWith("UPDATE passes")) {
          state.passesRevoked = 2;
          return { meta: { changes: 2 } };
        }
        if (s.includes("admin_audit_log")) state.audit.push(args[0]);
        return { meta: { changes: 1 } };
      },
    }; } };
  } };
}

test("credit_adjust idempotent, bounded, audited", async () => {
  const db = fakeDb();
  const a = await creditAdjust(db, { email: "a@example.com", delta: 50,
    idempotencyKey: "k1", reason: "goodwill" });
  assert.equal(a.ok, true); assert.equal(a.balance, 50);
  const b = await creditAdjust(db, { email: "a@example.com", delta: 50,
    idempotencyKey: "k1" });
  assert.equal(b.duplicate, true); assert.equal(b.balance, 50);
  assert.equal((await creditAdjust(db, { email: "a@example.com", delta: 0,
    idempotencyKey: "k2" })).ok, false);
  assert.equal((await creditAdjust(db, { email: "a@example.com", delta: 5 })).ok, false);
  assert.ok(db.state.audit.includes("credit_adjust"));
});

test("pass_revoke reports count", async () => {
  const db = fakeDb();
  const r = await passRevoke(db, { email: "a@example.com", kind: "trial" });
  assert.equal(r.revoked, 2); assert.equal(r.kind, "trial");
});

test("suspend pauses Stripe billing (void), unsuspend resumes", async () => {
  const db = fakeDb();
  const calls = [];
  const fetchFn = async (url, opts) => {
    calls.push({ url, body: opts.body });
    return { ok: true };
  };
  const env = { DB: db, STRIPE_SECRET_KEY: "sk_test_x" };
  const paused = await setBillingPaused(env,
    { email: "a@example.com" }, true, fetchFn);
  assert.equal(paused.billing_paused, true);
  assert.equal(paused.updated, 2);
  assert.ok(calls.every((c) => c.body === "pause_collection[behavior]=void"));
  const resumed = await setBillingPaused(env,
    { email: "a@example.com" }, false, fetchFn);
  assert.equal(resumed.billing_resumed, true);
  assert.equal(calls.at(-1).body, "pause_collection=");
});

test("no Stripe key: honest billing_paused:false, never faked", async () => {
  const db = fakeDb();
  const r = await setBillingPaused({ DB: db },
    { email: "a@example.com" }, true, async () => ({ ok: true }));
  assert.equal(r.billing_paused, false);
  assert.match(r.note, /manually in Stripe/);
});
