// Shared harness for the Stripe webhook test suites
// (stripe-webhook.test.mjs + stripe-webhook-refunds.test.mjs).
// No tests here — this file only builds the stub D1, the stub
// fetch (Resend + Stripe API), the throwaway Ed25519 keypair +
// webhook secret, and the Stripe-signed request helper.
//
// The keypair and secret below are THROWAWAY test values
// generated per run — never the production keypair in
// .licence-keygen.txt (which no test ever reads).
import { createHmac, generateKeyPairSync } from "node:crypto";

import { onRequest as webhook } from "./stripe-webhook.js";

export const WEBHOOK_SECRET = "whsec_testsecret_stripe_webhook";
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
export const PRIVATE_PEM = privateKey.export({ type: "pkcs8", format: "pem" });
export const PUBLIC_SPKI_B64 = publicKey.export({ type: "spki", format: "der" }).toString("base64");

// Live launch price ids (docs/stripe-vs-clerk.md §7) — used ONLY as
// the STRIPE_PRICE_IDS env example in these tests, never as
// hardcoded behaviour in the endpoint.
export const LIVE_PRICE_PRO = "price_1UgR0MGW6yc5Tf5GljpjGLoH";
export const PRICE_IDS = {
  price_1UgR0MGW6yc5Tf5GOIXgIXQv: "starter",
  [LIVE_PRICE_PRO]: "pro",
  price_1UgR0MGW6yc5Tf5GyoH2O7zj: "studio",
  price_1UgR0NGW6yc5Tf5GEsSd39VR: "studio", // bundle mints studio
  price_1UgR0MGW6yc5Tf5G9nfyhfkd: "topup",
};

export function makeStubDB(opts = {}) {
  const stripeColumns = opts.stripeColumns !== false;
  const subscriptionsTable = opts.subscriptionsTable !== false;
  const passesTable = opts.passesTable !== false;
  const licences = new Map(); // key_hash -> row
  const bySession = new Map(); // session id -> row
  const events = new Set();
  // Credits ledger (issue #32, migration 0008) — append-only rows.
  const credits = []; // {clerk_user_id, email, delta, kind, ref, sessionId, paymentIntent, note, created_at}
  const creditRefs = new Set();
  const usersByEmail = new Map(); // email -> {clerk_user_id, email}
  const usersByKeyHash = new Map(); // licence key_hash -> {clerk_user_id, email}
  const usersByClerk = new Map(); // clerk_user_id -> row (migration 0002)
  // Subscriptions (issue #33, migration 0006) — by stripe_subscription_id.
  const subscriptions = new Map();
  const noSubTable = () => { throw new Error("no such table: subscriptions"); };
  // Passes (issue #34, migration 0007) — row array, unique session
  // + once-per-account partial indexes enforced on insert.
  const passes = [];
  const noPassTable = () => { throw new Error("no such table: passes"); };
  return {
    licences, bySession, events, stripeColumns,
    credits, creditRefs, usersByEmail, usersByKeyHash, usersByClerk,
    subscriptions, subscriptionsTable, passes, passesTable,
    prepare(sql) {
      const s = sql.replace(/\s+/g, " ");
      return {
        bind(...args) {
          return {
            async first() {
              if (s.includes("FROM webhook_events")) return events.has(args[0]) ? { event_id: args[0] } : null;
              if (s.includes("FROM licences WHERE stripe_session_id")) {
                if (!stripeColumns) throw new Error("no such column: licences.stripe_session_id");
                const r = bySession.get(args[0]);
                return r ? { key_prefix: r.key_prefix, tier: r.tier } : null;
              }
              if (s.includes("FROM licences WHERE key_hash")) {
                const r = licences.get(args[0]);
                return r ? { tier: r.tier, status: r.status, reports_used: r.reports_used, seats: r.seats, email: r.email } : null;
              }
              if (s.includes("FROM credit_ledger") && s.includes("SUM(delta)")) {
                // Balance: rows owned by clerk_user_id, plus
                // unclaimed rows for the email. The two branches
                // never overlap (claimed rows have an id).
                const total = credits
                  .filter((c) => c.clerk_user_id === args[0] || (c.clerk_user_id == null && args[1] != null && c.email != null && c.email.toLowerCase() === String(args[1]).toLowerCase()))
                  .reduce((sum, c) => sum + c.delta, 0);
                return { balance: total };
              }
              if (s.includes("FROM credit_ledger") && s.includes("kind = 'refund'")) {
                const r = credits.find((c) => c.paymentIntent === args[0] && c.kind === "refund");
                return r ? { id: 1 } : null;
              }
              if (s.includes("FROM users WHERE email") || s.includes("FROM users WHERE lower(email)")) {
                const u = usersByEmail.get(args[0]);
                return u ? { clerk_user_id: u.clerk_user_id } : null;
              }
              if (s.includes("FROM users WHERE licence_key_hash")) {
                const u = usersByKeyHash.get(args[0]);
                return u ? { clerk_user_id: u.clerk_user_id } : null;
              }
              if (s.includes("FROM subscriptions WHERE stripe_subscription_id")) {
                if (!subscriptionsTable) noSubTable();
                return subscriptions.get(args[0]) || null;
              }
              if (s.includes("FROM passes WHERE stripe_session_id")) {
                if (!passesTable) noPassTable();
                return passes.find((r) => r.stripe_session_id === args[0]) || null;
              }
              if (s.includes("FROM users WHERE clerk_user_id")) {
                const u = usersByClerk.get(args[0]);
                return u ? { tier: u.tier || "free", licence_key_hash: u.licence_key_hash || null, status: u.status || "active", email: u.email } : null;
              }
              return null;
            },
            async all() {
              if (s.includes("FROM licences WHERE stripe_payment_intent")) {
                if (!stripeColumns) throw new Error("no such column: licences.stripe_payment_intent");
                const out = [...licences.values()].filter((r) => r.paymentIntent === args[0] && r.status === "active");
                return { results: out.map((r) => ({ key_prefix: r.key_prefix, tier: r.tier })) };
              }
              if (s.includes("FROM licences WHERE stripe_session_id")) {
                if (!stripeColumns) throw new Error("no such column: licences.stripe_session_id");
                const out = [...licences.values()].filter((r) => r.sessionId === args[0] && r.status === "active");
                return { results: out.map((r) => ({ key_prefix: r.key_prefix, tier: r.tier })) };
              }
              if (s.includes("FROM credit_ledger") && s.includes("stripe_payment_intent")) {
                const out = credits.filter((c) => c.paymentIntent === args[0] && c.kind === "topup");
                return { results: out.map((c) => ({ clerk_user_id: c.clerk_user_id, email: c.email })) };
              }
              if (s.includes("FROM subscriptions WHERE clerk_user_id")) {
                if (!subscriptionsTable) noSubTable();
                const out = [...subscriptions.values()].filter(
                  (r) => r.clerk_user_id === args[0]
                    || (r.clerk_user_id == null && r.email != null
                        && args[1] != null
                        && r.email.toLowerCase() === String(args[1]).toLowerCase()));
                return { results: out };
              }
              if (s.includes("FROM passes WHERE clerk_user_id")) {
                if (!passesTable) noPassTable();
                const out = passes.filter(
                  (r) => r.clerk_user_id === args[0]
                    || (r.email != null && r.email.toLowerCase() === args[1]));
                return { results: out };
              }
              return { results: [] };
            },
            async run() {
              if (s.includes("INSERT INTO licences")) {
                if (s.includes("stripe_session_id")) {
                  if (!stripeColumns) throw new Error("no such column: licences.stripe_session_id");
                  const [key_prefix, key_hash, tier, email, sessionId, customerId, paymentIntent, priceId, seats] = args;
                  const row = { key_prefix, key_hash, tier, email, sessionId, customerId, paymentIntent, priceId, seats, reports_used: 0, status: "active" };
                  licences.set(key_hash, row);
                  bySession.set(sessionId, row);
                } else {
                  const [key_prefix, key_hash, tier, email, seats] = args;
                  const row = { key_prefix, key_hash, tier, email, sessionId: null, customerId: null, paymentIntent: null, priceId: null, seats, reports_used: 0, status: "active" };
                  licences.set(key_hash, row);
                }
              } else if (s.includes("INSERT INTO webhook_events") || s.includes("INSERT OR IGNORE INTO webhook_events")) {
                events.add(args[0]);
              } else if (s.includes("UPDATE licences SET status")) {
                const [revokedAt, value] = args;
                for (const r of licences.values()) {
                  const match = s.includes("stripe_payment_intent") ? r.paymentIntent === value : r.sessionId === value;
                  if (match && r.status === "active") { r.status = "revoked"; r.revoked_at = revokedAt; }
                }
              } else if (s.includes("INSERT OR IGNORE INTO credit_ledger")) {
                const [clerk_user_id, email, delta, kind, ref, sessionId, paymentIntent, note, created_at] = args;
                if (ref != null && creditRefs.has(ref)) return { success: true, meta: { changes: 0 } };
                if (ref != null) creditRefs.add(ref);
                credits.push({ clerk_user_id: clerk_user_id ?? null, email, delta, kind, ref: ref ?? null, sessionId: sessionId ?? null, paymentIntent: paymentIntent ?? null, note: note ?? null, created_at });
                return { success: true, meta: { changes: 1 } };
              } else if (s.includes("UPDATE credit_ledger SET clerk_user_id")) {
                const [clerk_user_id, email] = args;
                let n = 0;
                for (const c of credits) {
                  if (c.clerk_user_id == null && c.email === email) { c.clerk_user_id = clerk_user_id; n++; }
                }
                return { success: true, meta: { changes: n } };
              } else if (s.includes("INSERT INTO passes")) {
                if (!passesTable) noPassTable();
                const [clerk_user_id, email, kind, tier, starts_at, expires_at,
                  reports_included, stripe_session_id, stripe_payment_intent, created_at] = args;
                if (stripe_session_id != null
                    && passes.some((r) => r.stripe_session_id === stripe_session_id)) {
                  throw new Error("UNIQUE constraint failed: passes.stripe_session_id");
                }
                if (["trial", "sample", "taster"].includes(kind)) {
                  const clash = passes.some((r) => r.kind === kind && (
                    (clerk_user_id != null && r.clerk_user_id === clerk_user_id)
                    || (email != null && r.email != null
                        && r.email.toLowerCase() === email.toLowerCase())));
                  if (clash) throw new Error("UNIQUE constraint failed: idx_passes_once");
                }
                passes.push({
                  id: passes.length + 1, clerk_user_id, email, kind, tier,
                  starts_at, expires_at, reports_included, reports_used: 0,
                  stripe_session_id, stripe_payment_intent,
                  status: "active", created_at,
                });
                return { success: true, meta: { changes: 1, last_row_id: passes.length } };
              } else if (s.includes("UPDATE passes SET status = 'revoked'")) {
                if (!passesTable) noPassTable();
                const [value] = args;
                const col = s.includes("stripe_payment_intent")
                  ? "stripe_payment_intent" : "stripe_session_id";
                let n = 0;
                for (const r of passes) {
                  if (r[col] === value && r.status === "active") { r.status = "revoked"; n++; }
                }
                return { success: true, meta: { changes: n } };
              } else if (s.includes("UPDATE passes SET clerk_user_id")) {
                if (!passesTable) noPassTable();
                const [clerkId, email] = args;
                let n = 0;
                for (const r of passes) {
                  if (r.clerk_user_id == null && r.email != null
                      && r.email.toLowerCase() === email) { r.clerk_user_id = clerkId; n++; }
                }
                return { success: true, meta: { changes: n } };
              } else if (s.includes("INSERT INTO subscriptions")) {
                if (!subscriptionsTable) noSubTable();
                const [clerk_user_id, email, stripe_customer_id, stripe_subscription_id,
                  stripe_price_id, tier, billing_period, status, current_period_end,
                  cancel_at_period_end, grace_until, created_at, updated_at] = args;
                const old = subscriptions.get(stripe_subscription_id);
                subscriptions.set(stripe_subscription_id, {
                  id: old ? old.id : subscriptions.size + 1,
                  clerk_user_id: clerk_user_id ?? (old ? old.clerk_user_id : null),
                  email: email ?? (old ? old.email : null),
                  stripe_customer_id: stripe_customer_id ?? (old ? old.stripe_customer_id : null),
                  stripe_subscription_id,
                  stripe_price_id: stripe_price_id ?? (old ? old.stripe_price_id : null),
                  tier, billing_period, status,
                  current_period_end: current_period_end ?? (old ? old.current_period_end : null),
                  cancel_at_period_end, grace_until,
                  reports_used_period: old ? old.reports_used_period : 0,
                  reports_period_start: old ? old.reports_period_start : null,
                  created_at: old ? old.created_at : created_at, updated_at,
                });
                return { success: true, meta: { changes: 1 } };
              } else if (s.includes("UPDATE subscriptions SET reports_used_period")) {
                if (!subscriptionsTable) noSubTable();
                const [periodStart, subId] = args;
                const r = subscriptions.get(subId);
                if (r) { r.reports_used_period = 0; r.reports_period_start = periodStart; }
                return { success: true, meta: { changes: r ? 1 : 0 } };
              } else if (s.includes("UPDATE subscriptions SET status = 'canceled'")) {
                if (!subscriptionsTable) noSubTable();
                const [periodEnd, updatedAt, customerId] = args;
                let n = 0;
                for (const r of subscriptions.values()) {
                  if (r.stripe_customer_id === customerId && r.status !== "canceled") {
                    r.status = "canceled"; r.current_period_end = periodEnd;
                    r.grace_until = null; r.cancel_at_period_end = 0;
                    r.updated_at = updatedAt; n++;
                  }
                }
                return { success: true, meta: { changes: n } };
              } else if (s.includes("INSERT INTO users")) {
                const [clerk_user_id, email, licence_key_hash, tier, created_at, updated_at] = args;
                const old = usersByClerk.get(clerk_user_id);
                const row = {
                  clerk_user_id, email,
                  licence_key_hash: licence_key_hash ?? (old ? old.licence_key_hash : null),
                  tier, created_at: old ? old.created_at : created_at, updated_at,
                };
                usersByClerk.set(clerk_user_id, row);
                usersByEmail.set(email, row);
                if (row.licence_key_hash) usersByKeyHash.set(row.licence_key_hash, row);
                return { success: true, meta: { changes: 1 } };
              }
              return { success: true, meta: { changes: 0 } };
            },
          };
        },
      };
    },
  };
}

/** Seed a licences row directly (bypasses the webhook mint path).
 * row: {keyHash, tier, email, status?}. */
export function seedLicence(db, row) {
  db.licences.set(row.keyHash, {
    key_prefix: row.keyPrefix || "DP2-TEST-0000000000000000",
    key_hash: row.keyHash, tier: row.tier, email: row.email,
    sessionId: null, customerId: null, paymentIntent: null,
    priceId: null, seats: 1, reports_used: 0,
    status: row.status || "active",
  });
}

/** Seed a linked-account row (migration 0002 users table). */
export function seedUser(db, { clerkUserId, email, keyHash }) {
  const u = { clerk_user_id: clerkUserId, email };
  db.usersByEmail.set(email, u);
  db.usersByClerk.set(clerkUserId, u);
  if (keyHash) db.usersByKeyHash.set(keyHash, u);
}

export function makeEnv(db, fetchCalls, overrides = {}) {
  return {
    DB: db,
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    STRIPE_SECRET_KEY: "sk_test_dummy_for_line_items",
    STRIPE_PRICE_IDS: JSON.stringify(PRICE_IDS),
    LICENCE_ED25519_PRIVATE_KEY: PRIVATE_PEM,
    LICENCE_ED25519_PUBLIC_KEY: PUBLIC_SPKI_B64,
    RESEND_API_KEY: "re_test_key",
    RESEND_FROM: "ArchiveCheck <licences@example.com>",
    APP_URL: "https://app.example.com",
    __fetchCalls: fetchCalls,
    ...overrides,
  };
}

export function signPayload(rawBody, secret = WEBHOOK_SECRET) {
  const ts = String(Math.floor(Date.now() / 1000));
  const v1 = createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex");
  return `t=${ts},v1=${v1}`;
}

export function installFetchStub(fetchCalls, lineItemsPriceId = LIVE_PRICE_PRO) {
  globalThis.fetch = async (url, opts = {}) => {
    fetchCalls.push({ url: String(url), headers: opts.headers || {}, body: opts.body || null });
    if (String(url).includes("api.resend.com/emails")) {
      return { ok: true, status: 200, json: async () => ({ id: "re_test123" }), text: async () => "{}" };
    }
    if (String(url).includes("/v1/checkout/sessions/") && String(url).includes("/line_items")) {
      return { ok: true, status: 200, json: async () => ({ data: [{ price: { id: lineItemsPriceId } }] }), text: async () => "{}" };
    }
    if (String(url).includes("/v1/customers/")) {
      return { ok: true, status: 200, json: async () => ({ email: "buyer@example.com" }), text: async () => "{}" };
    }
    if (String(url).includes("/v1/charges/")) {
      return { ok: true, status: 200, json: async () => ({ id: "ch_test123", customer: "cus_test123", payment_intent: "pi_test123" }), text: async () => "{}" };
    }
    return { ok: false, status: 404, json: async () => ({}), text: async () => "not found" };
  };
}

// Same as installFetchStub, but Resend fails (rate limit / bad key /
// down) so the email-failure path can be tested.
export function installFetchStubResendFails(fetchCalls, status = 429) {
  globalThis.fetch = async (url, opts = {}) => {
    fetchCalls.push({ url: String(url), headers: opts.headers || {}, body: opts.body || null });
    if (String(url).includes("api.resend.com/emails")) {
      return { ok: false, status, json: async () => ({ message: "rate limited" }), text: async () => "rate limited" };
    }
    return { ok: false, status: 404, json: async () => ({}), text: async () => "not found" };
  };
}

export function sessionCompletedEvent(eventId, sessionId, overrides = {}) {
  return {
    id: eventId, type: "checkout.session.completed",
    data: {
      object: {
        id: sessionId, customer: "cus_test123", payment_intent: "pi_test123",
        customer_details: { email: "buyer@example.com" }, payment_status: "paid",
        metadata: { tier: "pro", pricing: "launch", product: "archivecheck" },
        ...overrides,
      },
    },
  };
}

export async function postWebhook(env, event, headerOverride, method = "POST") {
  const rawBody = JSON.stringify({ livemode: true, ...event });
  const req = new Request("https://example.com/api/stripe-webhook", {
    method,
    headers: { "Stripe-Signature": headerOverride ?? signPayload(rawBody), "Content-Type": "application/json" },
    body: method === "POST" ? rawBody : undefined,
  });
  const res = await webhook({ request: req, env });
  return { status: res.status, body: await res.json() };
}
