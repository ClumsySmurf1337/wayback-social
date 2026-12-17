-- Studio seat invites + web replay-text run counter
-- (feature-gap audit 2026-12-15 §2.1/§2.3).
-- Both tables are also created lazily by the Functions
-- (functions/_lib/seats.js, functions/api/replay-text.js) so a
-- preview deploy works before this is applied by hand:
--   wrangler d1 execute wayback-social-licences --file migrations/0014_seats_replay.sql
-- seat_invites: owner = Studio account (subscription or linked
-- licence), 5 seats total incl. owner; invitee claims by
-- signing in with invitee_email. No searched handles, no keys.
-- replay_runs: recovered-text count per search run per owner
-- (owner_key is a clerk id / licence hash / hashed IP, never raw).

CREATE TABLE IF NOT EXISTS seat_invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_clerk_id TEXT NOT NULL,
  owner_email TEXT,
  invitee_email TEXT NOT NULL,
  member_clerk_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | active | revoked
  created_at INTEGER NOT NULL,
  claimed_at INTEGER,
  revoked_at INTEGER,
  UNIQUE(owner_clerk_id, invitee_email)
);
CREATE INDEX IF NOT EXISTS idx_seat_invites_invitee ON seat_invites (invitee_email);
CREATE INDEX IF NOT EXISTS idx_seat_invites_member ON seat_invites (member_clerk_id);

CREATE TABLE IF NOT EXISTS replay_runs (
  run_id TEXT NOT NULL,
  owner_key TEXT NOT NULL,
  recovered INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (run_id, owner_key)
);
