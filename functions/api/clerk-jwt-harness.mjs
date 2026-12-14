// Test harness: real RS256 Clerk-shaped session JWTs signed with a
// throwaway keypair, so JWKS verification in _lib/clerk-session.js
// is exercised for real (forged/unsigned tokens must fail).
// Token iss is the prod issuer; fetch stubs must answer
// /.well-known/jwks.json with clerkJwks() — see isJwksUrl().
import { generateKeyPairSync, sign } from "node:crypto";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
export const TEST_KID = "test-key-1";
export const TEST_ISSUER = "https://clerk.northforgelabs.dev";

export function clerkJwks() {
  const jwk = publicKey.export({ format: "jwk" });
  return { keys: [{ ...jwk, kid: TEST_KID, alg: "RS256", use: "sig" }] };
}
export function isJwksUrl(u) { return String(u).includes("/.well-known/jwks.json"); }
export function jwksResponse() {
  return { ok: true, status: 200, json: async () => clerkJwks(), text: async () => "{}" };
}

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
export function makeClerkToken({ sid = "sess_1", sub = "user_1", iss = TEST_ISSUER,
  exp = Math.floor(Date.now() / 1000) + 3600, kid = TEST_KID, alg = "RS256" } = {}) {
  const head = b64({ alg, typ: "JWT", kid });
  const body = b64({ sid, sub, iss, exp, nbf: Math.floor(Date.now() / 1000) - 10 });
  const sig = sign("RSA-SHA256", Buffer.from(head + "." + body), privateKey)
    .toString("base64url");
  return head + "." + body + "." + sig;
}
