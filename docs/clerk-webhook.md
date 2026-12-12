# Clerk webhook — user sync to D1

`POST /api/clerk-webhook` (`functions/api/clerk-webhook.js`) keeps the
D1 `users` table in step with Clerk accounts, so an account row (and
its email) exists from sign-up — before any purchase or licence link —
and deletions are marked instead of silently lingering.

## What it does

| Event | Effect |
|---|---|
| `user.created` / `user.updated` | Upsert `users` row: primary email only. Tier, `licence_key_hash` and suspension `status` are never touched (entitlement = licences/subscriptions/passes; suspension = admin actions). |
| `user.deleted` | Soft-delete: `deleted_at` set, row/history kept. Unknown user → tombstone row. |
| anything else | `200 {ignored}` — subscribing to extra events is harmless. |

Guarantees (Clerk/Svix delivery is at-least-once, unordered):

- **Signature**: Svix scheme verified manually
  (`functions/_lib/svix-signature.js`) — HMAC-SHA256 over
  `<svix-id>.<svix-timestamp>.<rawBody>`, key = base64-decoded
  `whsec_` secret, 5-minute tolerance, constant-time compare.
  Bad signature → 401. No secret configured → **503, fail closed**.
- **Idempotent**: `svix-id` claimed in `clerk_webhook_events`
  (migration `0012_clerk_webhook.sql`) before processing; redelivery
  → `200 {duplicate:true}`. If processing fails the claim is deleted
  and the answer is 500, so the Svix retry is processed for real.
- **Out-of-order guard**: `users.clerk_updated_at` holds the newest
  Clerk timestamp applied. Older events never overwrite the row — a
  late `user.created` cannot resurrect a deleted user; a newer
  create/update after deletion clears `deleted_at` (recreated).
- Schema (table + `deleted_at`/`clerk_updated_at` columns) is lazily
  ensured by the endpoint; migration 0012 is the canonical record.

Note: `deleted_at` is a marker only — entitlement/suspension checks
do not read it yet. A deleted Clerk account cannot sign in, so its
session tokens stop working at Clerk; wiring `deleted_at` into
`tier.js` is a follow-up if defence-in-depth is wanted.

## Setup (John / dashboard — per Clerk instance)

Production instance and Development (staging) instance each need
their own endpoint + secret:

1. Clerk Dashboard → instance (Production first) → **Webhooks** →
   **Add Endpoint**.
2. Endpoint URL:
   - Production: `https://deletedproof.northforgelabs.dev/api/clerk-webhook`
   - Development: `https://develop.deletedproof.pages.dev/api/clerk-webhook`
3. Subscribe to events: `user.created`, `user.updated`,
   `user.deleted` (only these three).
4. Create, then copy the endpoint's **Signing Secret** (`whsec_...`).
5. Set it in Cloudflare Pages (`deletedproof` project) as a secret —
   never in the repo, never PATCH `deployment_configs` without every
   secret value in hand (2026-12-11 wipe rule):
   - Production env: `CLERK_WEBHOOK_SECRET`
   - Preview env: `CLERK_WEBHOOK_SECRET_SANDBOX` (the endpoint accepts
     either name, so staging can also just use `CLERK_WEBHOOK_SECRET`)
6. Apply migration `0012_clerk_webhook.sql` to D1
   `wayback-social-licences` (optional — endpoint self-ensures, but
   keep the DB canonical).
7. Verify: Dashboard endpoint page → send a test `user.created`, or
   sign up a test account (`+clerk_test` address). Expect `200` in
   the endpoint's Message Attempts and a row in `users`. Replay of
   the same message should answer `200 {duplicate:true}`.

Until step 5 lands the endpoint answers 503 and Clerk retries then
gives up — no user sync, but sign-in/checkout are unaffected (the
row is also created on licence link / purchase claim).

## Tests

`node --test functions/api/clerk-webhook.test.mjs` — real SQLite
behind a D1-shaped wrapper, real Svix signatures: fail-closed 503,
401 bad/stale signature, create + duplicate dedupe, update preserves
tier/licence/suspension, out-of-order vs deletion, tombstone,
unknown-type ignore.
