-- wayback-social trial / sample passes — D1 schema (issue #34).
-- Database: wayback-social-licences (same DB as 0001_licences.sql).
-- Apply with: wrangler d1 execute wayback-social-licences --file migrations/0007_trial_passes.sql
-- or via the Cloudflare API (POST /accounts/{id}/d1/database/{uuid}/query).
--
-- What lives here: one row per time-limited pass (John's spec,
-- 2026-11-27): the 7-day free trial (Starter caps, no evidence
-- reports, once per account ever, no card), the $0.50 Sample pass
-- (24h Starter + 1 evidence report, once per account), the $1
-- Taster (7d Starter + 1 report, once per account) and the $5
-- Week Pro (7d Pro + 1 report, repeatable). A pass is NOT a
-- licence key: no key is minted, the row is the entitlement and
-- expiry is enforced server-side from expires_at (a signed key
-- payload carries no expiry, so a pasted key alone could never
-- prove a pass is still live). When a pass expires the account
-- simply drops back to whatever else it owns (free / pack /
-- subscription) — nothing auto-renews, nothing auto-charges.
--
-- Ownership mirrors subscriptions (0006) / credit_ledger (0008):
-- clerk_user_id when checkout (or the trial request) carried it,
-- else email-keyed with clerk_user_id NULL until claimed on
-- sign-in. email is stored lowercased by functions/_lib/passes.js.
--
-- Once-per-account kinds (trial/sample/taster) are enforced twice:
-- in code (passes.js checks clerk id AND email, so a second
-- account with the same email is refused too) and by the partial
-- unique indexes below (the race-proof backstop). A refunded /
-- revoked pass still counts as used — the intro offer does not
-- reset on refund (the $0.50 prod check refunds the Sample pass
-- and the account stays sample-used; see docs/issues-draft-34-trial.md).
-- week_pro has no unique index: it is a repeatable rental.
--
-- Timestamps are unix seconds (INTEGER), matching users (0002)
-- and subscriptions (0006). status: active | expired | revoked.
-- 'expired' is only ever written lazily (nothing sweeps rows);
-- entitlement always re-checks expires_at, so a stale 'active'
-- row past its expiry grants nothing.
-- Never searched handles, never pack contents, never raw keys.

CREATE TABLE IF NOT EXISTS passes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clerk_user_id TEXT,                    -- NULL until claimed (guest checkout)
  email TEXT,                            -- buyer/account email, lowercased; NULL only if Clerk reported none
  kind TEXT NOT NULL,                    -- trial | sample | taster | week_pro
  tier TEXT NOT NULL,                    -- starter | pro (caps while the pass is live)
  starts_at INTEGER NOT NULL,            -- unix seconds
  expires_at INTEGER NOT NULL,           -- unix seconds; entitlement ends here, server-checked
  reports_included INTEGER NOT NULL DEFAULT 0,  -- evidence reports bundled with the pass
  reports_used INTEGER NOT NULL DEFAULT 0,
  stripe_session_id TEXT UNIQUE,         -- cs_... for paid passes; NULL for the free trial
  stripe_payment_intent TEXT,            -- pi_...; refund/dispute revocation key
  status TEXT NOT NULL DEFAULT 'active', -- active | expired | revoked
  created_at INTEGER NOT NULL            -- unix seconds
);

CREATE INDEX IF NOT EXISTS idx_passes_clerk ON passes (clerk_user_id);
CREATE INDEX IF NOT EXISTS idx_passes_email ON passes (email);
CREATE INDEX IF NOT EXISTS idx_passes_payment_intent ON passes (stripe_payment_intent);
CREATE INDEX IF NOT EXISTS idx_passes_status_expiry ON passes (status, expires_at);

-- Once-per-account backstops (trial/sample/taster only). Two
-- indexes because ownership is clerk-id OR email: the same person
-- must not get a second intro pass by signing up again with the
-- same email, nor by changing email on the same account.
CREATE UNIQUE INDEX IF NOT EXISTS idx_passes_once_clerk
  ON passes (kind, clerk_user_id)
  WHERE kind IN ('trial', 'sample', 'taster') AND clerk_user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_passes_once_email
  ON passes (kind, lower(email))
  WHERE kind IN ('trial', 'sample', 'taster') AND email IS NOT NULL;
