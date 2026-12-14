import test from "node:test";
import assert from "node:assert/strict";
import { createSearchSession, broadGate } from "./broad-gate.js";

// In-memory D1 stub honouring the gate's SQL shapes.
function fakeDb() {
  const sessions = new Map();
  return { sessions, prepare(sql) {
    return { bind(...args) { this.args = args; return this; },
      async run() {
        if (sql.startsWith("CREATE") || sql.startsWith("DELETE")) return { meta: { changes: 0 } };
        if (sql.startsWith("INSERT")) {
          const [id, tier, fn, budget, exp] = this.args;
          sessions.set(id, { id, tier, find_networks: fn, row_budget: budget,
            shown: "[]", rows_returned: 0, expires_at: exp });
          return { meta: { changes: 1 } };
        }
        if (sql.includes("json_insert")) {
          const [net, id] = this.args; const s = sessions.get(id);
          const shown = JSON.parse(s.shown);
          if (!s || shown.length >= s.find_networks || shown.includes(net)) {
            return { meta: { changes: 0 } };
          }
          shown.push(net); s.shown = JSON.stringify(shown);
          return { meta: { changes: 1 } };
        }
        if (sql.includes("rows_returned=rows_returned+")) {
          // Conditional debit: only lands while it fits the budget.
          const [n, id] = this.args; const s = sessions.get(id);
          if (!s || s.rows_returned + n > s.row_budget) {
            return { meta: { changes: 0 } };
          }
          s.rows_returned += n;
          return { meta: { changes: 1 } };
        }
        return { meta: { changes: 0 } };
      },
      async first() {
        const s = sessions.get(this.args[0]);
        return s ? { ...s } : null;
      } };
  } };
}
const req = (sid, net) => ({ headers: { get: (h) =>
  h === "x-broad-session" ? sid : h === "x-broad-network" ? net : null } });

test("free broad: 2 networks shown, third locked count-only", async () => {
  const env = { DB: fakeDb() };
  const s = await createSearchSession(env,
    { tier: "free", caps: { archive_limit: 10, find_networks: 2 } });
  assert.equal((await broadGate(env, req(s.session_id, "x"), 5)).allowRows, 5);
  assert.equal((await broadGate(env, req(s.session_id, "instagram"), 5)).allowRows, 5);
  const third = await broadGate(env, req(s.session_id, "facebook"), 7);
  assert.equal(third.allowRows, 0); assert.equal(third.lockedCount, 7);
  // already-shown network still allowed; zero-row network claims no slot
  assert.equal((await broadGate(env, req(s.session_id, "x"), 2)).allowRows, 2);
});
test("unknown network claims no slot and spends no budget", async () => {
  const env = { DB: fakeDb() };
  const s = await createSearchSession(env,
    { tier: "free", caps: { archive_limit: 10, find_networks: 2 } });
  const bogus = await broadGate(env, req(s.session_id, "myspace"), 5);
  assert.equal(bogus.allowRows, 0); assert.equal(bogus.lockedCount, 5);
  // Both real slots + full budget still available afterwards.
  assert.equal((await broadGate(env, req(s.session_id, "x"), 10)).allowRows, 10);
  assert.equal((await broadGate(env, req(s.session_id, "reddit"), 10)).allowRows, 10);
});

test("row budget is a hard cap across parallel-pattern debits", async () => {
  const env = { DB: fakeDb() };
  const s = await createSearchSession(env,
    { tier: "free", caps: { archive_limit: 10, find_networks: 2 } });
  // Budget = 20. Two patterns of one shown network debit 10 + 10;
  // a third call (fallback source, same network) is count-only,
  // and the second shown network cannot overspend either.
  assert.equal((await broadGate(env, req(s.session_id, "x"), 10)).allowRows, 10);
  assert.equal((await broadGate(env, req(s.session_id, "x"), 10)).allowRows, 10);
  const third = await broadGate(env, req(s.session_id, "x"), 10);
  assert.equal(third.allowRows, 0); assert.equal(third.lockedCount, 10);
  const other = await broadGate(env, req(s.session_id, "reddit"), 4);
  assert.equal(other.allowRows, 0); assert.equal(other.lockedCount, 4);
  // Budget-exhausted network did not claim the second slot.
  const sess = env.DB.sessions.get(s.session_id);
  assert.deepEqual(JSON.parse(sess.shown), ["x"]);
  assert.equal(sess.rows_returned, 20);
});

test("no session = single search ungated; bogus session locked", async () => {
  const env = { DB: fakeDb() };
  assert.equal((await broadGate(env, req(null, "x"), 5)).allowRows, 5);
  assert.equal((await broadGate(env, req("bogus", "x"), 5)).allowRows, 0);
});
