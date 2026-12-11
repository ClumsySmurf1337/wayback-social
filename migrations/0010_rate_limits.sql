-- Rate-limit buckets (server-side caps + rate limiting round,
-- docs/prod-gap-audit.md §2).
-- Database: wayback-social-licences (same DB as 0001_licences.sql).
-- Apply with: wrangler d1 execute wayback-social-licences --file migrations/0010_rate_limits.sql
-- or via the Cloudflare API (POST /accounts/{id}/d1/database/{uuid}/query).
--
-- One row per bucket per UTC hour. bucket_key is "ip:<sha256 hex>"
-- (the IP is hashed, never stored raw — privacy promise) or
-- "lic:<licence key_hash>". window_start is unix seconds at the
-- hour boundary. Rows older than 2 hours are pruned opportunistically
-- by functions/_lib/rate-limit.js; no handles, keys, or raw IPs here.

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket_key, window_start)
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_window
  ON rate_limit_buckets(window_start);
