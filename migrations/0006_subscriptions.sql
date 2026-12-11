-- wayback-social subscriptions — D1 schema (issue #33).
-- Database: wayback-social-licences (same DB as 0001_licences.sql).
-- Apply with: wrangler d1 execute wayback-social-licences --file migrations/0006_subscriptions.sql
-- or via the Cloudflare API (POST /accounts/{id}/d1/database/{uuid}/query).
--
-- What lives here: one row per Stripe subscription. The row is the
-- authority for subscription entitlement (functions/_lib/
-- subscription.js effectiveTier): tier + status + current_period_end
-- + grace_until decide whether the account currently gets the tier.
-- A row is owned by a Clerk account (clerk_user_id) when checkout
-- carried it (session metadata / client_reference_id); a guest
-- checkout leaves clerk_user_id NULL and the row is claimed by email
-- on sign-in, same pattern as credit_ledger (migration 0008).
-- email is nullable because customer.subscription.* events carry no
-- email — checkout.session.completed / invoice events fill it in.
--
-- Timestamps are unix seconds (INTEGER), matching users (0002) and
-- Stripe's own current_period_end. reports_* tracks the Studio-sub
-- evidence allowance (10/month while subscribed; one-time Studio
-- keeps licences.reports_used, 10 total — the two never mix).
-- Never searched handles, never pack contents, never raw keys.

CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clerk_user_id TEXT,                    -- NULL until claimed (guest checkout)
  email TEXT,                            -- buyer email; NULL until an event carries it
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT NOT NULL UNIQUE,  -- sub_...
  stripe_price_id TEXT,                  -- price_... of the current plan
  tier TEXT NOT NULL,                    -- starter | pro | studio
  billing_period TEXT NOT NULL DEFAULT 'month',  -- month | year
  status TEXT NOT NULL DEFAULT 'incomplete',
    -- active | past_due | canceled | unpaid | incomplete
    -- (Stripe trialing is stored as active, incomplete_expired as
    -- canceled, paused as past_due — see _lib/subscription.js)
  current_period_end INTEGER,            -- unix seconds; tier kept until here after cancel
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,  -- 0 | 1
  grace_until INTEGER,                   -- unix seconds; 7-day failed-payment grace
  reports_used_period INTEGER NOT NULL DEFAULT 0,   -- Studio-sub evidence reports this month
  reports_period_start INTEGER,          -- unix seconds; anchor for the monthly reset
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_clerk ON subscriptions (clerk_user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_email ON subscriptions (email);
CREATE INDEX IF NOT EXISTS idx_subscriptions_customer ON subscriptions (stripe_customer_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions (status);
