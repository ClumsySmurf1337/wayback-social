// Shared rate limiting for Pages Functions — coarse D1 counters so
// one script cannot burn the shared 100k/day Functions budget or get
// the egress IP banned by the archives (docs/prod-gap-audit.md §2;
// matters more while the bot check is off).
//
// checkRateLimit(env, request, tierInfo) -> null when allowed, else
// { status: 429, body, headers } in the proxy error shape.
//
// Buckets (migration 0010_rate_limits.sql): one row per bucket per
// UTC hour —
//   ip:<sha256(cf-connecting-ip)>   never the raw IP (privacy promise)
//   lic:<licence key_hash>          when a licence resolved
// Limits are proxy hits/hour (one search fans out to ~5 proxies;
// one broad all-networks search is ~150-250 hits, #123):
//   anonymous 600 · free (key/account) 1,200 · starter 3,000 ·
//   pro 10,000 · studio 30,000.
// Anonymous 600 = at least two full broad searches/hour for a
// fresh visitor before any 429 (the old 300 could 429 mid-second-
// search, returning partial networks). Shared-IP (NAT) users
// share the IP bucket — stated in pricing.yaml rate_limits and
// the pricing page FAQ. Fail-open without D1 stays: limiting
// must never fail a search (WAF is the outer layer).
// The same limit applies to each bucket the request touches.
//
// Best-effort by design: no D1 binding, a missing table, or any
// counter error means "allowed" — limiting must never fail a search.
// Old buckets are pruned opportunistically when a fresh bucket row
// is created. Nothing here logs handles, keys, or raw IPs.
//
// NOTE: files under functions/_lib/ are ignored by the Pages
// Functions router (underscore prefix) — this is not a route.

export const RATE_LIMITS_PER_HOUR = {
  anonymous: 600,
  free: 1200,
  starter: 3000,
  pro: 10000,
  studio: 30000,
};

const HOUR_MS = 3600_000;

export function limitFor(tierInfo) {
  if (tierInfo && tierInfo.admin) return Infinity; // admin uncapped
  if (!tierInfo || tierInfo.source === "anonymous") {
    return RATE_LIMITS_PER_HOUR.anonymous;
  }
  return RATE_LIMITS_PER_HOUR[tierInfo.tier] || RATE_LIMITS_PER_HOUR.free;
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function bucketKeys(request, tierInfo) {
  const keys = [];
  const get = (n) => (request.headers && request.headers.get(n)) || "";
  // Only Cloudflare's own header is trusted: x-forwarded-for is
  // caller-supplied off-Cloudflare and rotating it would mint a
  // fresh bucket per request.
  const ip = get("cf-connecting-ip");
  if (ip) keys.push("ip:" + await sha256Hex(ip));
  if (tierInfo && tierInfo.licenceKeyHash) {
    keys.push("lic:" + tierInfo.licenceKeyHash);
  }
  return keys;
}

async function bumpBucket(db, bucketKey, windowStart) {
  const row = await db.prepare(
    "INSERT INTO rate_limit_buckets (bucket_key, window_start, count) " +
    "VALUES (?, ?, 1) " +
    "ON CONFLICT(bucket_key, window_start) " +
    "DO UPDATE SET count = count + 1 RETURNING count")
    .bind(bucketKey, windowStart).first();
  return row ? row.count : 1;
}

export async function checkRateLimit(env, request, tierInfo, nowMs, scope) {
  if (!env || !env.DB) return null; // not configured — open (local dev)
  try {
    const now = nowMs || Date.now();
    const windowStart = Math.floor(now / HOUR_MS) * 3600; // unix seconds
    const limit = limitFor(tierInfo);
    let keys = await bucketKeys(request, tierInfo);
    // Scoped buckets (e.g. authed endpoints) count separately from
    // proxy search so account calls never eat the search budget.
    if (scope) keys = keys.map((k) => scope + ":" + k);
    let pruned = false;
    for (const key of keys) {
      const count = await bumpBucket(env.DB, key, windowStart);
      if (count === 1 && !pruned) {
        pruned = true;
        // Opportunistic prune: buckets older than 2 hours are dead.
        try {
          await env.DB.prepare(
            "DELETE FROM rate_limit_buckets WHERE window_start < ?")
            .bind(windowStart - 7200).run();
        } catch (e) { /* prune is housekeeping, never fatal */ }
      }
      if (count > limit) {
        const retryAfter = Math.max(1,
          Math.ceil((windowStart * 1000 + HOUR_MS - now) / 1000));
        return {
          status: 429,
          headers: { "Retry-After": String(retryAfter) },
          body: {
            error: "rate limit reached — " + limit +
              " requests/hour on the " +
              (tierInfo.source === "anonymous" ? "anonymous" : tierInfo.tier) +
              " tier. Try again in " + Math.ceil(retryAfter / 60) +
              " min, or upgrade for a higher limit.",
            tier: tierInfo.tier,
            limit_per_hour: limit,
            retry_after_seconds: retryAfter,
          },
        };
      }
    }
  } catch (e) {
    return null; // counter failure must never fail the search
  }
  return null;
}
