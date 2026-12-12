-- Clerk webhook user sync (docs/clerk-webhook.md).
-- Database: wayback-social-licences (same DB as 0001/0002).
-- Apply with: wrangler d1 execute wayback-social-licences --file migrations/0012_clerk_webhook.sql
-- or via the Cloudflare API (POST /accounts/{id}/d1/database/{uuid}/query).
--
-- functions/api/clerk-webhook.js also lazily creates the dedupe
-- table and these columns if missing, so deploying the endpoint
-- before this migration cannot break user sync; this file is the
-- canonical record.

-- Soft-delete marker: user.deleted sets deleted_at (unix seconds)
-- instead of removing the row, so licence links, suspension state
-- and audit history survive. A later user.created/updated with a
-- newer Clerk timestamp clears it (account recreated).
ALTER TABLE users ADD COLUMN deleted_at INTEGER;

-- Last Clerk-side change applied to this row, milliseconds
-- (data.updated_at, or the event timestamp for deletions).
-- Out-of-order guard: an event older than this never overwrites
-- the row, so a late user.created cannot resurrect a deleted
-- user and a stale user.updated cannot clobber a newer email.
ALTER TABLE users ADD COLUMN clerk_updated_at INTEGER;

-- Idempotency: one row per processed svix-id. Svix retries with
-- the same svix-id, so a redelivery is a no-op. The endpoint
-- claims the id before processing and deletes the claim if
-- processing fails, so a genuine failure still gets retried.
CREATE TABLE IF NOT EXISTS clerk_webhook_events (
  svix_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  received_at INTEGER NOT NULL  -- unix seconds
);
