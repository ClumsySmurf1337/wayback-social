import test from "node:test";
import assert from "node:assert/strict";
import { verifyJwtSignature, issuerFromPublishableKey } from "./clerk-session.js";
import { makeClerkToken, isJwksUrl, jwksResponse } from "../api/clerk-jwt-harness.mjs";

globalThis.fetch = async (url) => {
  if (isJwksUrl(url)) return jwksResponse();
  throw new Error("unexpected fetch " + url);
};
const env = {};
const rejects = async (tok, status) =>
  assert.rejects(() => verifyJwtSignature(env, tok), (e) => e.status === status);

test("valid RS256 token verifies", async () => {
  const p = await verifyJwtSignature(env, makeClerkToken({ sub: "user_9" }));
  assert.equal(p.sub, "user_9");
});
test("forged payload (real sid/sub, tampered) rejected", async () => {
  const [h, , s] = makeClerkToken().split(".");
  const body = Buffer.from(JSON.stringify({
    sid: "sess_1", sub: "user_admin", iss: "https://clerk.northforgelabs.dev",
    exp: Math.floor(Date.now() / 1000) + 999999 })).toString("base64url");
  await rejects(`${h}.${body}.${s}`, 401);
});
test("unsigned / alg none / wrong issuer / expired / unknown kid rejected", async () => {
  await rejects("h." + Buffer.from(JSON.stringify({ sid: "s", sub: "u" })).toString("base64url") + ".s", 401);
  await rejects(makeClerkToken({ alg: "none" }), 401);
  await rejects(makeClerkToken({ iss: "https://evil.example" }), 401);
  await rejects(makeClerkToken({ exp: Math.floor(Date.now() / 1000) - 3600 }), 401);
  await rejects(makeClerkToken({ kid: "nope" }), 401);
});
test("issuer derived from publishable key (prod vs dev)", () => {
  const pk = (host) => "pk_live_" + Buffer.from(host + "$").toString("base64");
  assert.equal(issuerFromPublishableKey(pk("clerk.northforgelabs.dev")),
    "https://clerk.northforgelabs.dev");
  assert.equal(issuerFromPublishableKey("garbage"), null);
});
