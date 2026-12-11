-- Pack upload ledger (evidence-pack audit 2026-12-11): per-licence
-- monthly upload quota + ownership record for presigned downloads.
-- One row per distinct pack (key_hash, sha256); re-presigning the
-- same pack is idempotent. No handles/results — hash + size only.
-- Endpoint also CREATEs IF NOT EXISTS lazily, so quota enforcement
-- does not silently depend on this migration being applied first.
CREATE TABLE IF NOT EXISTS pack_uploads (
  key_hash TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  object_key TEXT NOT NULL,
  size INTEGER NOT NULL,
  tier TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (key_hash, sha256)
);
CREATE INDEX IF NOT EXISTS idx_pack_uploads_key_time
  ON pack_uploads(key_hash, created_at);
