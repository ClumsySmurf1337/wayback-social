-- Text-fetch credits ledger (issue #32).
-- Database: wayback-social-licences.
-- Apply with: wrangler d1 execute wayback-social-licences --file migrations/0008_credit_ledger.sql
-- or via the Cloudflare API (POST /accounts/{id}/d1/database/{uuid}/query).
-- Do NOT apply from this VM without John's approval tap — the D1
-- list/apply step is a human-gated action (see docs/issues.md #32).
--
-- What lives here: the authoritative text-fetch credits ledger.
-- One row per credit movement (append-only — balances are SUM(delta),
-- never a mutable counter, so a retried write can never silently
-- double-count and the full history is auditable). Credits are tied
-- to the Clerk account (clerk_user_id) when known; a top-up bought
-- by a guest (no Clerk id at checkout) is keyed by email with
-- clerk_user_id NULL until the buyer signs in and the balance
-- endpoint claims it (see functions/_lib/credits.js claimPendingCredits).
-- The Clerk public_metadata.credits_balance mirror is display-only:
-- D1 wins on drift, and GET /api/credits/balance repairs it.
-- Credits never expire (pricing.yaml launch.topup_credits: 500
-- credits for $15; kind 'grant' is reserved for the subscription
-- build's monthly grants — issue #33).
--
-- Kinds: topup (+500 on a $15 purchase) | spend (negative, text
-- fetched beyond the tier's included fetch_text cap) | refund
-- (negative, a refunded top-up debits back up to the current
-- balance — never below zero) | grant (subscription monthly
-- credits, issue #33) | adjustment (manual, with a note).
-- `ref` is the idempotency key: Stripe checkout session id for a
-- top-up, the CLI's per-run UUID for a spend, the Stripe refund
-- event id for a refund. The UNIQUE partial index makes a
-- redelivery a no-op (INSERT OR IGNORE, meta.changes 0).
CREATE TABLE IF NOT EXISTS credit_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clerk_user_id TEXT,              -- NULL until claimed by email (guest purchase)
  email TEXT NOT NULL,             -- buyer email — the claim key for guest rows
  delta INTEGER NOT NULL,          -- +500 top-up, -N spend, -N refund, +N grant
  kind TEXT NOT NULL,              -- topup | spend | refund | grant | adjustment
  ref TEXT,                        -- idempotency key (see header)
  stripe_session_id TEXT,          -- checkout session that bought the credits
  stripe_payment_intent TEXT,      -- for linking a charge.refunded to its credit row
  note TEXT,
  created_at INTEGER NOT NULL      -- unix seconds
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_credit_ledger_ref ON credit_ledger(ref) WHERE ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_credit_ledger_user ON credit_ledger(clerk_user_id);
CREATE INDEX IF NOT EXISTS idx_credit_ledger_email ON credit_ledger(email);
CREATE INDEX IF NOT EXISTS idx_credit_ledger_pi ON credit_ledger(stripe_payment_intent);
