/* Node tests for web/api-auth.js — credential headers + proxy
 * gate/rate-limit/suspended errors.
 * Run: node web/api-auth.test.js  (no deps, no browser).
 */
"use strict";
const AA = require("./api-auth.js");

let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log("PASS  " + name); }
  else { failed++; console.log("FAIL  " + name + (extra ? "  ->  " + extra : "")); }
}
function fakeStore(initial) {
  const m = Object.assign({}, initial || {});
  return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = v; },
           removeItem: (k) => { delete m[k]; } };
}

async function main() {
  global.location = { pathname: "/" };
  let modeHeaders = await AA.credentialHeaders();
  check("homepage requests Free search mode", modeHeaders["x-archivecheck-search-mode"] === "free");
  global.location.pathname = "/dashboard.html";
  modeHeaders = await AA.credentialHeaders();
  check("dashboard retains account search tier", !("x-archivecheck-search-mode" in modeHeaders));
  delete global.location;
  /* --- credential headers --- */
  AA._setStore(fakeStore({}));
  AA._setAuth(null);
  let h = await AA.credentialHeaders();
  check("anonymous: no headers", Object.keys(h).length === 0, JSON.stringify(h));

  AA._setStore(fakeStore({ ws_licence: "DP2-PRO-AAAAAAAAAAAAAAAA-sig" }));
  h = await AA.credentialHeaders();
  check("licence key header", h["x-licence-key"] === "DP2-PRO-AAAAAAAAAAAAAAAA-sig");
  check("no Authorization without sign-in", !("Authorization" in h));

  AA._setAuth({ isSignedIn: () => true, getSessionToken: async () => "tok_1" });
  h = await AA.credentialHeaders();
  check("both headers when key + signed in",
    h["x-licence-key"] && h.Authorization === "Bearer tok_1", JSON.stringify(h));

  AA._setStore(fakeStore({}));
  h = await AA.credentialHeaders();
  check("Bearer only when signed in, no key",
    h.Authorization === "Bearer tok_1" && !("x-licence-key" in h));

  AA._setAuth({ isSignedIn: () => false, getSessionToken: async () => "tok_1" });
  h = await AA.credentialHeaders();
  check("signed out: no Bearer even if token exists", !("Authorization" in h));

  AA._setAuth({ isSignedIn: () => true, getSessionToken: async () => { throw new Error("boom"); } });
  AA._setStore(fakeStore({ ws_licence: "DP2-PRO-AAAAAAAAAAAAAAAA-sig" }));
  h = await AA.credentialHeaders();
  check("token failure keeps licence header, no throw", h["x-licence-key"] && !("Authorization" in h));

  /* --- gate / 429 / suspended errors --- */
  AA.clearGate();
  check("gate cleared", AA.lastGate() === null && AA.gateMessage() === "");

  const gate = AA.proxyError(403, {
    error: "Arquivo.pt keyword search is a Pro feature — your current tier is free. Upgrade to Pro to use it.",
    tier: "free", required_tier: "pro", feature: "keyword_search",
  }, "Arquivo.pt");
  check("403 gate flagged", gate.gate === true && gate.requiredTier === "pro" && gate.feature === "keyword_search");
  check("403 gate message has upgrade prompt", /Pro feature/.test(gate.message) && /Pricing/.test(gate.message), gate.message);
  check("403 gate remembered", AA.lastGate() === gate && AA.gateMessage() === gate.message);

  const gateFlag = AA.proxyError(403, {
    error: "Live check is a Starter feature — your current tier is free.",
    tier: "free", required_tier: "starter", feature: "live_check", flag: "licence_suspended",
  }, "Live check");
  check("403 gate carries flag", gateFlag.flag === "licence_suspended" && gateFlag.requiredTier === "starter");

  const rl = AA.proxyError(429, {
    error: "rate limit reached — 300 requests/hour on the anonymous tier. Try again in 12 min, or upgrade for a higher limit.",
    tier: "free", limit_per_hour: 300, retry_after_seconds: 700,
  }, "The Wayback Machine");
  check("429 flagged with retry", rl.rateLimited === true && rl.retryAfterSeconds === 700 && rl.limitPerHour === 300);
  check("429 message kept", /rate limit reached/.test(rl.message) && /12 min/.test(rl.message));

  const susp = AA.proxyError(403, {
    ok: false, error: "account suspended — contact sales@deletedproof.northforgelabs.dev",
  }, "Live check");
  check("suspended flagged, message as-is",
    susp.suspended === true &&
    susp.message === "account suspended — contact sales@deletedproof.northforgelabs.dev");

  const generic = AA.proxyError(502, { error: "upstream down" }, "Ghostarchive");
  check("generic error not a gate", !generic.gate && !generic.rateLimited && !generic.suspended);
  check("generic keeps server error", generic.message === "upstream down");
  const generic2 = AA.proxyError(504, null, "Ghostarchive");
  check("generic fallback names source + status", generic2.message === "Ghostarchive answered HTTP 504");
  check("generic does not overwrite remembered gate", AA.lastGate() === susp);

  /* --- throwIfProxyError --- */
  let threw = null;
  try {
    await AA.throwIfProxyError({ ok: false, status: 429,
      json: async () => ({ error: "rate limit reached", tier: "free", limit_per_hour: 300, retry_after_seconds: 60 }) },
      "Arquivo.pt");
  } catch (e) { threw = e; }
  check("throwIfProxyError throws 429 gate error", threw && threw.rateLimited === true);

  let okThrew = false;
  try { await AA.throwIfProxyError({ ok: true, status: 200 }, "Arquivo.pt"); }
  catch (e) { okThrew = true; }
  check("throwIfProxyError no-op on OK", okThrew === false);

  console.log(failed === 0 ? `\nAll ${passed} api-auth checks passed.` : `\n${failed} api-auth check(s) FAILED.`);
  process.exit(failed === 0 ? 0 : 1);
}
main().catch((e) => { console.error("api-auth test crashed:", e); process.exit(1); });
