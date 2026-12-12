// Run: node --test functions/_lib/alert-email.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { sendAlertEmail, alertWebhookProblem, DEFAULT_ALERT_EMAIL } from "./alert-email.js";
import { sendTopupReceiptEmail } from "./licence-email.js";

test("no RESEND_API_KEY: stub logs and reports not sent, never throws", async () => {
  const r = await sendAlertEmail({}, { subject: "x", text: "y" });
  assert.equal(r.sent, false);
  assert.equal(r.to, DEFAULT_ALERT_EMAIL);
});

test("with key: posts to Resend, ALERT_EMAIL wins", async () => {
  let call;
  globalThis.fetch = async (url, opts) => {
    call = { url, body: JSON.parse(opts.body) };
    return { ok: true, json: async () => ({ id: "em_1" }) };
  };
  const r = await sendAlertEmail(
    { RESEND_API_KEY: "re_test", ALERT_EMAIL: "ops@example.com" },
    { subject: "boom", text: "detail" });
  assert.equal(r.sent, true);
  assert.equal(call.body.to[0], "ops@example.com");
  assert.match(call.body.subject, /\[ArchiveCheck\] boom/);
});

test("Resend failure and fetch throw both degrade to sent:false", async () => {
  globalThis.fetch = async () => ({ ok: false, status: 403, text: async () => "nope" });
  assert.equal((await sendAlertEmail({ RESEND_API_KEY: "k" }, { subject: "s", text: "t" })).sent, false);
  globalThis.fetch = async () => { throw new Error("net down"); };
  assert.equal((await sendAlertEmail({ RESEND_API_KEY: "k" }, { subject: "s", text: "t" })).sent, false);
});

test("alertWebhookProblem triggers: 5xx, licence email fail, refused pass; else null", async () => {
  const env = {}; // stub mode
  assert.ok(await alertWebhookProblem(env, { provider: "Stripe", status: 500, body: { error: "x" } }));
  assert.ok(await alertWebhookProblem(env, { provider: "Stripe", status: 200, body: { email_sent: false, tier: "pro" } }));
  assert.ok(await alertWebhookProblem(env, { provider: "Stripe", status: 200, body: { refused: "once_per_account" } }));
  assert.equal(await alertWebhookProblem(env, { provider: "Stripe", status: 200, body: { ok: true } }), null);
  // top-up receipt failure is not a licence re-issue alert
  assert.equal(await alertWebhookProblem(env, { provider: "Stripe", status: 200, body: { email_sent: false, credited: 500 } }), null);
});

test("topup receipt email: balance in subject/body, skipped without key", async () => {
  assert.equal((await sendTopupReceiptEmail({}, { email: "b@example.com", credits: 500, balance: 750 })).sent, false);
  let body;
  globalThis.fetch = async (url, opts) => {
    body = JSON.parse(opts.body);
    return { ok: true, json: async () => ({ id: "em_2" }) };
  };
  const r = await sendTopupReceiptEmail({ RESEND_API_KEY: "k" },
    { email: "b@example.com", credits: 500, balance: 750 });
  assert.equal(r.sent, true);
  assert.match(body.subject, /500 text-fetch credits/);
  assert.match(body.text, /New balance: 750 credits/);
});
