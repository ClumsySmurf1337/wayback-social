// Shared tier resolution + request-gate helpers for Pages Functions —
// the one place that knows what a caller is entitled to, so the four
// archive proxies and /api/live-check enforce the same caps the web
// UI shows (docs/prod-gap-audit.md §1: caps were client-side only).
//
// resolveTier(env, request) -> { tier, caps, source, licenceKeyHash?, flag? }
//   tier:   "free" | "starter" | "pro" | "studio" (bundle mints studio)
//   caps:   the tier's caps (see CAPS below)
//   source: "licence" | "clerk" | "anonymous"
//   flag:   set when a presented credential did not unlock its tier
//           ("licence_invalid" | "licence_suspended" | "licence_revoked"
//           | "licence_refunded") — the caller still gets free caps,
//           never an error: a bad key must not break free search.
//
// Resolution order:
//   1. Licence key — header "x-licence-key" or query "licence_key"
//      (the web console does not send it yet; see the wiring note in
//      the build report). Verified by ./verify-key.js (DP2 signature
//      / DP1 HMAC when LICENCE_SECRET is set — it is not set in prod,
//      so demo DP1 keys unlock nothing there). When D1 has a row for
//      the key, the row is the authority: non-active status (revoked /
//      refunded / suspended) drops to free. No row + valid signature
//      keeps the signed tier (same rule as licence-check.js).
//   2. Clerk session — Authorization: Bearer <jwt>, verified by
//      ./clerk-session.js; tier from the users table (migration
//      0002), dropped to free if the linked licence is non-active.
//   3. Anonymous = free.
//
// Never throws and never logs: missing D1/tables/secrets, a bad key,
// or a dead Clerk API all degrade to the next source. Searched
// handles, raw keys and raw IPs are never logged or stored here.
//
// CAPS is a synced copy of pricing.yaml (the single source of truth —
// scripts/sync_pricing.py regenerates plans.py + web/config.js; this
// copy is guarded by functions/_lib/tier.test.mjs, which parses
// pricing.yaml and fails on drift). Change caps in pricing.yaml,
// re-run the sync, then update CAPS here.
//
// NOTE: files under functions/_lib/ are ignored by the Pages
// Functions router (underscore prefix) — this is not a route.
import { verifyLicenceKey } from "./verify-key.js";
import { keyHash } from "./dp2.js";
import { verifyClerkSession, bearerToken } from "./clerk-session.js";
import { effectiveTier } from "./subscription.js";
import { isUserSuspended, suspensionForKey } from "./suspension.js";
import { activePass } from "./passes.js";
import { seatMembership } from "./seats.js";

// find_networks = networks whose broad-search RESULTS are shown
// (all 14 are checked for every tier; locked = aggregate count only).
export const CAPS = {
  free:    { archive_limit: 10,    find_networks: 2,  batch_targets: 1,
             fetch_text: 2,     evidence_reports: 0,  seats: 1 },
  starter: { archive_limit: 250,   find_networks: 7,  batch_targets: 10,
             fetch_text: 100,   evidence_reports: 0,  seats: 1 },
  pro:     { archive_limit: 2500,  find_networks: 14, batch_targets: 50,
             fetch_text: 1000,  evidence_reports: 0,  seats: 1 },
  studio:  { archive_limit: 25000, find_networks: 14, batch_targets: 200,
             fetch_text: 10000, evidence_reports: 10, seats: 5 },
};

// Feature gates from pricing.yaml `features` (the ones a Function
// can enforce; exports/evidence_pack/commercial_use are UI/report
// concerns handled elsewhere).
export const FEATURE_MIN_TIER = {
  deleted_diff: "starter",
  keyword_search: "pro",
};

const TIER_RANK = { free: 0, starter: 1, pro: 2, studio: 3 };

export function normalizeTier(tier) {
  const t = String(tier || "").toLowerCase();
  if (t === "bundle") return "studio"; // bundle mints a studio licence
  return TIER_RANK[t] != null ? t : "free";
}

export function tierAtLeast(tier, minTier) {
  return TIER_RANK[normalizeTier(tier)] >= TIER_RANK[normalizeTier(minTier)];
}

function result(tier, source, extra) {
  const t = normalizeTier(tier);
  return { tier: t, caps: CAPS[t], source, ...(extra || {}) };
}

async function licenceRow(env, hash) {
  if (!env || !env.DB || !hash) return null;
  try {
    return await env.DB.prepare(
      "SELECT tier, status, email FROM licences WHERE key_hash = ?")
      .bind(hash).first();
  } catch (e) {
    return null; // table missing / D1 hiccup — signature still counts
  }
}

async function tierFromLicence(env, key) {
  const check = await verifyLicenceKey(key, env || {});
  if (!check.valid) return { flag: "licence_invalid" };
  let hash = null;
  try { hash = await keyHash(key); } catch (e) { /* hash is best-effort */ }
  const row = await licenceRow(env, hash);
  if (row && row.status !== "active") {
    return { flag: "licence_" + row.status, licenceKeyHash: hash };
  }
  // Account suspension behind an otherwise-active licence (linked
  // user row / buyer email) also drops the key path to free —
  // otherwise a suspended account keeps paid caps via its key.
  if (row && env && env.DB
      && (await suspensionForKey(env.DB, hash, row.email)).suspended) {
    return { flag: "licence_suspended", licenceKeyHash: hash };
  }
  return result(row ? row.tier : check.tier, "licence",
    { licenceKeyHash: hash, licenceEmail: (row && row.email) || undefined });
}

async function tierFromClerk(env, request) {
  if (!request.headers || typeof request.headers.get !== "function") return null;
  const token = bearerToken(request);
  if (!token || !env || !env.CLERK_SECRET_KEY || !env.DB) return null;
  let session;
  try {
    session = await verifyClerkSession(env, token);
  } catch (e) {
    return null; // invalid/expired session — anonymous, not an error
  }
  let user = null;
  try {
    user = await env.DB.prepare(
      "SELECT tier, licence_key_hash FROM users WHERE clerk_user_id = ?")
      .bind(session.userId).first();
  } catch (e) {
    return null;
  }
  // Suspended account (migration 0009): no paid caps on proxies.
  if (await isUserSuspended(env.DB, {
    clerkUserId: session.userId, email: session.email,
  })) {
    return result("free", "clerk", { flag: "account_suspended" });
  }
  let licenceTier = "free";
  let flag;
  if (user && user.licence_key_hash) {
    const row = await licenceRow(env, user.licence_key_hash);
    if (row && row.status !== "active") {
      flag = "licence_" + row.status;
    } else if (row) {
      licenceTier = row.tier;
    } else {
      licenceTier = user.tier;
    }
  } else if (user) {
    licenceTier = user.tier;
  }
  licenceTier = normalizeTier(licenceTier);
  // Subscription entitlement (migration 0006): max(sub, licence).
  // Sub-only buyers have no users row / licence — they still get caps.
  let tier = licenceTier;
  try {
    const eff = await effectiveTier(env.DB, {
      clerkUserId: session.userId, email: session.email, licenceTier,
    });
    if (eff && eff.tier) tier = eff.tier;
  } catch (e) { /* pre-0006: licence tier stands */ }
  // Pass entitlement (migration 0007, issue #34): max(..., pass).
  // Trial/sample holders have no key — the row is the entitlement
  // and expiry is re-checked in activePass on every request.
  let admin = false;
  try {
    const pass = await activePass(env.DB, {
      clerkUserId: session.userId, email: session.email,
    });
    if (pass && TIER_RANK[normalizeTier(pass.tier)]
        > TIER_RANK[normalizeTier(tier)]) tier = pass.tier;
    admin = !!(pass && pass.kind === "admin_grant");
  } catch (e) { /* pre-0007: tier stands */ }
  // Seat entitlement (audit 2026-12-15 §2.3): an invitee on a
  // Studio owner's pool gets Studio while the owner still holds
  // it. Checked last so it only ever raises the tier.
  let seat = false;
  if (!admin && normalizeTier(tier) !== "studio") {
    try {
      const member = await seatMembership(env.DB, {
        clerkUserId: session.userId, email: session.email,
      });
      if (member) { tier = "studio"; seat = true; }
    } catch (e) { /* no seat table yet: tier stands */ }
  }
  return result(tier, "clerk", {
    flag: normalizeTier(tier) === "free" ? flag : undefined,
    licenceKeyHash: (user && user.licence_key_hash) || undefined,
    clerkUserId: session.userId, email: session.email || undefined,
    ...(admin ? { admin: true } : {}),
    ...(seat ? { seat: true } : {}),
  });
}

export async function resolveTier(env, request) {
  try {
    const url = new URL(request.url);
    const key = ((request.headers && request.headers.get("x-licence-key")) ||
      url.searchParams.get("licence_key") || "").trim();
    if (key) {
      const fromKey = await tierFromLicence(env, key);
      // A valid key does not cap the account: max(key, account)
      // — a Starter key stored on the device must not hide a
      // Studio subscription / Week Pro / admin grant signed in
      // on the same request. (Suspended accounts still get free
      // from the Clerk path; the key path checks its own
      // suspension via the licence row.)
      const fromClerk = await tierFromClerk(env, request);
      if (fromKey.tier) {
        if (fromClerk && (fromClerk.admin
            || TIER_RANK[fromClerk.tier] > TIER_RANK[fromKey.tier])) {
          return { ...fromClerk,
            licenceKeyHash: fromClerk.licenceKeyHash
              || fromKey.licenceKeyHash,
            licenceEmail: fromKey.licenceEmail };
        }
        // Key wins the tier, but a signed-in identity still
        // rides along (credits/seats key on the account).
        return fromClerk && fromClerk.clerkUserId
          ? { ...fromKey, clerkUserId: fromClerk.clerkUserId,
              email: fromClerk.email,
              ...(fromClerk.admin ? { admin: true } : {}) }
          : fromKey;
      }
      // Bad/suspended key: try Clerk, else free — flag survives so
      // the UI can say why the paid caps did not apply.
      if (fromClerk && fromClerk.tier !== "free") return fromClerk;
      return result("free", fromClerk ? "clerk" : "anonymous",
        { flag: fromKey.flag, licenceKeyHash: fromKey.licenceKeyHash });
    }
    const fromClerk = await tierFromClerk(env, request);
    if (fromClerk) return fromClerk;
  } catch (e) {
    // Resolution must never break a search — free caps it is.
  }
  return result("free", "anonymous");
}

// Search pages may request the Free experience while retaining their
// authenticated identity for abuse controls and account status. The request
// can only reduce entitlements; it never grants a paid tier.
export async function resolveSearchTier(env, request) {
  const resolved = await resolveTier(env, request);
  if (!request.headers || request.headers.get("x-archivecheck-search-mode") !== "free") return resolved;
  return { ...resolved, tier: "free", caps: CAPS.free, admin: false };
}

// Gate check for a paid feature. Returns null when allowed, else
// { status: 403, body } with the proxy error shape ({error, ...})
// plus tier/required_tier so the UI can prompt an honest upgrade.
export function tierGate(tierInfo, feature, label) {
  const required = FEATURE_MIN_TIER[feature];
  if (!required || tierAtLeast(tierInfo.tier, required)) return null;
  const name = required === "pro" ? "Pro" : "Starter";
  return {
    status: 403,
    body: {
      error: label + " is a " + name + " feature — your current tier is " +
        tierInfo.tier + ". Upgrade to " + name + " to use it.",
      tier: tierInfo.tier,
      required_tier: required,
      feature,
      ...(tierInfo.flag ? { flag: tierInfo.flag } : {}),
    },
  };
}

// Clamp a caller-supplied limit to the tier cap. Returns null for a
// malformed limit (caller answers 400, same as before); absent limit
// defaults to 50 or the cap, whichever is smaller.
export function clampLimit(raw, caps) {
  const cap = caps.archive_limit;
  if (raw == null || raw === "") return Math.min(50, cap);
  if (!/^\d+$/.test(String(raw).trim())) return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return Math.min(n, cap);
}

// Free date range: last 2 years. Wider/all-time is Starter+ (John
// 2026-12-11). Returns clamped YYYYMMDD from (floor applied when
// free and from is empty/older); paid tiers unchanged.
export const FREE_RANGE_YEARS = 2;
export function clampFromDate(tier, from, now) {
  if (tier !== "free") return from || "";
  const d = now ? new Date(now) : new Date();
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCFullYear(d.getUTCFullYear() - FREE_RANGE_YEARS);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  const floor = d.toISOString().slice(0,10).replace(/-/g,"");
  return (!from || from < floor) ? floor : from;
}

// CORS: our own hosts only (apex + branded subdomains, Pages preview,
// localhost dev). Reflects an allowed Origin; anything else gets no
// Access-Control-Allow-Origin header at all — other sites can no
// longer embed the proxies on our Functions budget.
export function corsOrigin(request) {
  const origin = (request.headers && request.headers.get("Origin")) || "";
  let host;
  try {
    const u = new URL(origin);
    if (u.username || u.password || (u.pathname !== "/" && u.pathname !== "")) return null;
    host = u.hostname.toLowerCase();
  } catch (e) {
    return null;
  }
  if (["archivecheck.northforgelabs.dev",
       "deletedproof.northforgelabs.dev",
       "handlehistory.northforgelabs.dev",
       "posttrace.northforgelabs.dev",
       "pastproof.northforgelabs.dev",
       "app.deletedproof.northforgelabs.dev",
       "verify.deletedproof.northforgelabs.dev",
       "osint.deletedproof.northforgelabs.dev",
       "legal.deletedproof.northforgelabs.dev"].includes(host) ||
      host === "deletedproof.pages.dev" ||
      host.endsWith(".deletedproof.pages.dev") ||
      host === "localhost" || host === "127.0.0.1") {
    return origin;
  }
  return null;
}

export function corsHeaders(request) {
  const origin = corsOrigin(request);
  return origin
    ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" }
    : {};
}

// A search-proxy answer depends on who asked (tier caps from the
// licence key / Clerk token) and, in broad search, on the session
// slot state. A `public, max-age` answer cached by the browser
// under the bare URL would be replayed for a later request whose
// rows should be locked or clamped differently — locked broad
// rows leaking from cache, or a paid answer served after sign-out.
// Credentialed / broad-session answers are therefore no-store;
// only anonymous single-search answers stay publicly cacheable,
// and Vary names the headers the answer depends on either way.
export const SEARCH_VARY =
  "Authorization, x-licence-key, x-broad-session, x-broad-network, x-archivecheck-search-mode";
export function searchCacheControl(request, cacheable) {
  const h = request && request.headers;
  let priv = !!(h && typeof h.get === "function" &&
    (h.get("authorization") || h.get("x-licence-key") ||
     h.get("x-broad-session")));
  if (!priv && request && request.url) {
    try { priv = new URL(request.url).searchParams.has("licence_key"); } catch (e) {}
  }
  return cacheable && !priv ? "public, max-age=300" : "no-store";
}
export function appendSearchVary(headers) {
  const existing = headers.get("vary");
  headers.set("vary", existing ? existing + ", " + SEARCH_VARY : SEARCH_VARY);
}
