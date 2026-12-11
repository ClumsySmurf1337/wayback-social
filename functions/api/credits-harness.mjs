// Shared harness for the credits endpoint tests
// (credits-balance.test.mjs + credits-spend.test.mjs + the
// top-up / refund tests in the Stripe webhook suites).
// No network, no real Clerk/Stripe/D1.
//
// The stub D1 lives in stripe-webhook-harness.mjs (makeStubDB —
// extended with credit_ledger + users); this file adds the Clerk
// Backend API fetch stub, a fake Clerk session JWT, and small
// request helpers for the two endpoints.
//
// Clerk stub behaviour (opts):
//   userId (default "user_test123"), email (default
//   "buyer@example.com"), metadataBalance (default 0 — the value
//   GET /v1/users/:id reports as public_metadata.credits_balance),
//   metadata404 (default false — when true, PATCH
//   /v1/users/:id/metadata answers 404 so the legacy PATCH
//   /v1/users/:id fallback is exercised).
// Every Clerk call is recorded in fetchCalls like the Stripe
// harness does. Non-Clerk URLs fall through to the previously
// installed global fetch (if any) or a 404.
import { onRequest as balance } from "./credits/balance.js";
import { onRequest as spend } from "./credits/spend.js";

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString("base64url");
}

/** Fake Clerk session JWT — the endpoints only decode the
 * payload ({sid, sub}); the signature is never checked locally
 * (the session is verified against the Clerk API instead). */
export function makeSessionToken({ sid = "sess_test", sub = "user_test123" } = {}) {
  return `${b64url({ alg: "none", typ: "JWT" })}.${b64url({ sid, sub })}.fakesig`;
}

export function installClerkFetchStub(fetchCalls, opts = {}) {
  const prevFetch = globalThis.fetch;
  const userId = opts.userId || "user_test123";
  const email = opts.email || "buyer@example.com";
  const metadataBalance = opts.metadataBalance ?? 0;
  const metadata404 = !!opts.metadata404;
  globalThis.fetch = async (url, fetchOpts = {}) => {
    const u = String(url);
    // Clerk URLs are recorded here; anything else is delegated to
    // the previously installed stub, which records it itself —
    // recording here too would double-count every call.
    if (!u.includes("api.clerk.com")) {
      if (typeof prevFetch === "function") return prevFetch(u, fetchOpts);
      return { ok: false, status: 404, json: async () => ({}), text: async () => "not found" };
    }
    fetchCalls.push({ url: u, method: fetchOpts.method || "GET", headers: fetchOpts.headers || {}, body: fetchOpts.body || null });
    if (u.includes("api.clerk.com/v1/sessions/")) {
      return { ok: true, status: 200, json: async () => ({ status: "active", user_id: userId }), text: async () => "{}" };
    }
    if (u.includes("api.clerk.com/v1/users/") && u.endsWith("/metadata") && (fetchOpts.method || "GET") === "PATCH") {
      if (metadata404) return { ok: false, status: 404, json: async () => ({ error: "not found" }), text: async () => "not found" };
      return { ok: true, status: 200, json: async () => ({ id: userId }), text: async () => "{}" };
    }
    if (u.includes("api.clerk.com/v1/users/") && (fetchOpts.method || "GET") === "PATCH") {
      return { ok: true, status: 200, json: async () => ({ id: userId }), text: async () => "{}" };
    }
    if (u.includes("api.clerk.com/v1/users/")) {
      return {
        ok: true, status: 200,
        json: async () => ({
          id: userId,
          email_addresses: [{ id: "em_1", email_address: email }],
          primary_email_address_id: "em_1",
          public_metadata: { credits_balance: metadataBalance },
        }),
        text: async () => "{}",
      };
    }
    return { ok: false, status: 404, json: async () => ({}), text: async () => "not found" };
  };
}

export function makeCreditsEnv(db, overrides = {}) {
  return {
    DB: db,
    CLERK_SECRET_KEY: "sk_test_clerk_dummy",
    LICENCE_ED25519_PUBLIC_KEY: overrides.publicKey || "",
    // A dummy DP1 secret so malformed keys answer 400 (bad key)
    // instead of 503 (verifier unconfigured).
    LICENCE_SECRET: overrides.licenceSecret || "test-licence-secret",
    ...overrides,
  };
}

async function callEndpoint(handler, env, path, { method = "GET", token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const req = new Request(`https://example.com${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await handler({ request: req, env });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

export function getBalance(env, opts = {}) {
  const qs = opts.key ? `?key=${encodeURIComponent(opts.key)}` : "";
  return callEndpoint(balance, env, `/api/credits/balance${qs}`, { token: opts.token });
}

export function postSpend(env, body) {
  return callEndpoint(spend, env, "/api/credits/spend", { method: "POST", body });
}
