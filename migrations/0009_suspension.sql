-- Account/licence suspension (prod gap audit §3, John's order
-- 2026-12-11: suspension explicitly included in the full build).
-- Database: wayback-social-licences (same DB as 0001/0002).
-- Apply with: wrangler d1 execute wayback-social-licences --file migrations/0009_suspension.sql
-- or via the Cloudflare API (POST /accounts/{id}/d1/database/{uuid}/query).
--
-- What lives here: the suspension flags + an append-only audit log
-- of admin actions. Suspension is REVERSIBLE and distinct from
-- revocation: a refund revokes a licence forever (status
-- 'revoked'/'refunded', webhook-driven); an admin suspends an
-- account or licence for abuse and can unsuspend it. Enforcement
-- lives in functions/_lib/suspension.js consumers (licence-check,
-- link-licence, evidence-usage, packs-upload, credits spend/
-- balance); the admin actions live in functions/api/admin.js.
--
-- PRIVACY: the audit log stores the action, the target type/id
-- (Clerk user id, email, or licence key PREFIX — never the raw key,
-- never searched handles, never IPs) and the admin's reason.

-- User-level suspension. status: active | suspended. Rows created
-- before this migration default to 'active'. A tombstone row with
-- clerk_user_id 'email:<email>' may exist when an email was
-- suspended before that person ever linked a key (pre-emptive
-- ban); enforcement checks by email as well as by Clerk id, so
-- the tombstone still bites after they sign up and link.
ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE users ADD COLUMN suspended_at INTEGER;      -- unix seconds, NULL when active
ALTER TABLE users ADD COLUMN suspension_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_users_status ON users (status);

-- Licence-level suspension. licences.status (migration 0001) gains
-- a fourth value: active | suspended | revoked | refunded.
-- Unsuspend only ever moves suspended -> active; it never
-- resurrects a revoked/refunded licence.
ALTER TABLE licences ADD COLUMN suspended_at INTEGER;   -- unix seconds, NULL when not suspended
ALTER TABLE licences ADD COLUMN suspension_reason TEXT;

-- Append-only admin audit log. One row per admin action
-- (suspend/unsuspend of a user or licence). target_id is a Clerk
-- user id, an email, or a licence key_prefix — never a raw key.
CREATE TABLE IF NOT EXISTS admin_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,        -- suspend_user | unsuspend_user | suspend_licence | unsuspend_licence
  target_type TEXT NOT NULL,   -- user | licence
  target_id TEXT NOT NULL,     -- clerk_user_id | email | key_prefix
  reason TEXT,
  created_at INTEGER NOT NULL  -- unix seconds
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_target
  ON admin_audit_log (target_type, target_id);
