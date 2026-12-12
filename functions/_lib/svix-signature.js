// Svix webhook signature verification — Clerk sends webhooks via
// Svix (docs/clerk-webhook.md). Manual verify, no svix SDK dep:
//   signed content = "<svix-id>.<svix-timestamp>.<rawBody>"
//   signature      = base64(HMAC-SHA256(key, signed content))
//   key            = base64-decode(secret after the "whsec_" prefix)
// Headers: svix-id, svix-timestamp (unix seconds), svix-signature
// ("v1,<base64sig>" — space-separated when several keys are active
// during a rotation; one valid v1 signature is enough).
// 5-minute tolerance, constant-time compare, never unsigned.
import { createHmac, timingSafeEqual } from "node:crypto";

export const SVIX_TOLERANCE_S = 300;

/** Verify Svix headers against the raw body. Returns {ok, reason}. */
export function verifySvixSignature(rawBody, headers, secrets, nowMs = Date.now()) {
  const id = headers.get("svix-id");
  const ts = headers.get("svix-timestamp");
  const sigHeader = headers.get("svix-signature");
  if (!id || !ts || !sigHeader) return { ok: false, reason: "missing svix headers" };
  const age = Math.abs(nowMs / 1000 - Number(ts));
  if (!Number.isFinite(age) || age > SVIX_TOLERANCE_S) {
    return { ok: false, reason: "stale timestamp — possible replay" };
  }
  const provided = sigHeader.split(" ")
    .map((part) => part.split(","))
    .filter(([version, sig]) => version === "v1" && sig)
    .map(([, sig]) => sig);
  if (provided.length === 0) return { ok: false, reason: "no v1 signature" };
  for (const secret of (secrets || []).filter(Boolean)) {
    const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
    if (key.length === 0) continue;
    const expected = createHmac("sha256", key)
      .update(`${id}.${ts}.${rawBody}`).digest("base64");
    for (const sig of provided) {
      if (sig.length === expected.length &&
          timingSafeEqual(Buffer.from(sig, "utf8"), Buffer.from(expected, "utf8"))) {
        return { ok: true, reason: "valid" };
      }
    }
  }
  return { ok: false, reason: "signature mismatch" };
}
