import assert from "node:assert";
import { resendCheck, TEST_RECIPIENT } from "./resend-check.js";

const env = { RESEND_API_KEY: "re_test", RESEND_FROM: "ArchiveCheck <licences@deletedproof.northforgelabs.dev>" };
let calls = [];
globalThis.fetch = async (url, init = {}) => {
  calls.push({ url, method: init.method || "GET", body: init.body });
  if (url.endsWith("/domains")) {
    return { ok: true, status: 200, json: async () => ({ data: [
      { id: "d1", name: "deletedproof.northforgelabs.dev", status: "verified", region: "us-east-1" },
    ] }) };
  }
  if (url.endsWith("/emails")) {
    return { ok: true, status: 200, json: async () => ({ id: "em_1" }) };
  }
  return { ok: false, status: 404, json: async () => ({}) };
};
let r = await resendCheck(env, { testEmail: true });
assert.equal(r.domain.status, "verified");
assert.equal(r.test_email.sent, true);
assert.equal(r.test_email.to, TEST_RECIPIENT);
const sentBody = JSON.parse(calls.find((c) => c.url.endsWith("/emails")).body);
assert.deepEqual(sentBody.to, [TEST_RECIPIENT]);

// Unverified domain: verify triggered, no test send.
calls = [];
globalThis.fetch = async (url, init = {}) => {
  calls.push({ url, method: init.method || "GET" });
  if (url.endsWith("/domains")) {
    return { ok: true, status: 200, json: async () => ({ data: [
      { id: "d1", name: "deletedproof.northforgelabs.dev", status: "pending" },
    ] }) };
  }
  if (url.endsWith("/verify")) return { ok: true, status: 200, json: async () => ({}) };
  return { ok: false, status: 500, json: async () => ({}) };
};
r = await resendCheck(env, { verify: true, testEmail: true });
assert.equal(r.verify_triggered, true);
assert.equal(r.test_email.sent, false);

// No key: honest failure, no fetch.
r = await resendCheck({}, { testEmail: true });
assert.equal(r.ok, false);
console.log("resend-check tests pass");
