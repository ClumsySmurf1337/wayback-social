// Account (Clerk Bearer) evidence-report allowance for
// functions/api/evidence-usage.js — pass holders and Studio
// subscribers have no licence key, so a signed-in account
// consumes from its own allowance: active pass first (it expires
// soonest; passes.reports_used, migration 0007), then the Studio
// subscription's monthly allowance
// (subscriptions.reports_used_period, migration 0006, lazy
// calendar-month roll via ./subscription.js reportsAllowance),
// then a linked one-time Studio licence's 10 total
// (licences.reports_used) — account-first buyers may have no key
// stored in the browser, so the account path must see it too.
// GET returns the combined {used, included, remaining} plus a
// per-source breakdown ({pass, subscription}); POST
// {idempotency_key} consumes one from the first source with
// reports left. Suspended account: 403. The idempotency log's
// key_hash column carries the owner ref ("pass:<id>" /
// "sub:<stripe_subscription_id>") on this path — same table, same
// claim-then-increment pattern, no second log.
//
// Extracted from evidence-usage.js (438 lines) unchanged; the
// endpoint passes its json/localHint response helpers in so the
// wire shape stays defined in one place.
//
// NOTE: files under functions/_lib/ are ignored by the Pages
// Functions router (underscore prefix) — this is not a route.
import {
  SUSPENDED_ERROR, isUserSuspended,
} from "./suspension.js";
import { verifyClerkSession } from "./clerk-session.js";
import {
  claimPasses, passEntitlement, passState, passesForAccount,
} from "./passes.js";
import {
  effectiveTier, maxTier, reportsAllowance,
} from "./subscription.js";

/* --- account (Clerk Bearer) allowance: pass + Studio sub --- */

/** The account's evidence allowance across pass + subscription.
 * Claims guest rows first (email match), like link-licence.
 * Pass choice for consuming: entitled pass with reports left,
 * soonest expiry first (use it before it lapses); the reported
 * pass state is that row, else the best live pass. Missing
 * 0006/0007 tables degrade to no allowance from that source. */
async function accountAllowance(env, session, nowSec) {
  const now = nowSec || Math.floor(Date.now() / 1000);
  await claimPasses(env.DB, { clerkUserId: session.userId, email: session.email });
  if (session.email) {
    try {
      await env.DB.prepare(
        `UPDATE subscriptions SET clerk_user_id = ?, updated_at = ?
         WHERE clerk_user_id IS NULL AND lower(email) = lower(?)`
      ).bind(session.userId, now, session.email).run();
    } catch (e) {
      if (!/no such table/i.test(e?.message || "")) throw e;
    }
  }
  const passRows = (await passesForAccount(env.DB, {
    clerkUserId: session.userId, email: session.email,
  })).filter((r) => passEntitlement(r, now));
  const withReports = passRows
    .filter((r) => (r.reports_included || 0) > (r.reports_used || 0))
    .sort((a, b) => a.expires_at - b.expires_at);
  const passRow = withReports[0] ||
    passRows.sort((a, b) => b.expires_at - a.expires_at)[0] || null;
  // Totals aggregate every entitled pass (Sample + Taster each
  // carry 1 report); consumption still takes the soonest-expiry
  // row with reports left (passRow).
  const pass = passRow ? {
    row: passRow,
    included: passRows.reduce((n, r) => n + (r.reports_included || 0), 0),
    used: passRows.reduce((n, r) => n + (r.reports_used || 0), 0),
    remaining: passRows.reduce((n, r) => n
      + Math.max(0, (r.reports_included || 0) - (r.reports_used || 0)), 0),
  } : null;

  const eff = await effectiveTier(env.DB, {
    clerkUserId: session.userId, email: session.email,
    licenceTier: "free", now,
  });
  const subRow = eff && eff.subscription ? eff.subscription : null;
  const subAllow = subRow ? reportsAllowance(subRow, now) : null;
  const sub = subRow ? { row: subRow, ...subAllow } : null;

  // Linked one-time licence (Studio = 10 total, others 0).
  let licence = null;
  try {
    const user = await env.DB.prepare(
      "SELECT licence_key_hash FROM users WHERE clerk_user_id = ?"
    ).bind(session.userId).first();
    if (user && user.licence_key_hash) {
      const lic = await env.DB.prepare(
        "SELECT tier, status, reports_used FROM licences WHERE key_hash = ?"
      ).bind(user.licence_key_hash).first();
      if (lic && lic.status === "active") {
        const inc = lic.tier === "studio" || lic.tier === "bundle" ? 10 : 0;
        licence = { hash: user.licence_key_hash, tier: lic.tier,
          included: inc, used: lic.reports_used || 0,
          remaining: Math.max(0, inc - (lic.reports_used || 0)) };
      }
    }
  } catch (e) {
    if (!/no such table/i.test(e?.message || "")) throw e;
  }

  const included = (pass ? pass.included : 0) + (sub ? sub.included : 0)
    + (licence ? licence.included : 0);
  const used = (pass ? pass.used : 0) + (sub ? sub.used : 0)
    + (licence ? licence.used : 0);
  return {
    now, pass, sub, licence,
    tier: maxTier(maxTier(passRow ? passRow.tier : "free",
      subRow ? subRow.tier : "free"), licence ? licence.tier : "free"),
    used, included, remaining: Math.max(0, included - used),
  };
}

function accountCounts(allow) {
  return {
    used: allow.used,
    included: allow.included,
    remaining: allow.remaining,
    tier: allow.tier,
    status: "active",
    source: "server",
    pass: allow.pass ? passState(allow.pass.row, allow.now) : null,
    licence: allow.licence ? {
      tier: allow.licence.tier,
      reports_included: allow.licence.included,
      reports_used: allow.licence.used,
      reports_remaining: allow.licence.remaining,
    } : null,
    subscription: allow.sub ? {
      tier: allow.sub.row.tier,
      status: allow.sub.row.status,
      reports_included: allow.sub.included,
      reports_used: allow.sub.used,
      reports_remaining: allow.sub.remaining,
      reports_period_start: allow.sub.periodStart,
    } : null,
  };
}

export async function handleAccountGet(env, token, localUsed, { json, localHint }) {
  if (!env.DB) {
    return localHint(localUsed, "free", false,
      "server count unavailable (D1 not bound) — local count shown");
  }
  const session = await verifyClerkSession(env, token);
  const allow = await accountAllowance(env, session);
  if (await isUserSuspended(env.DB, {
    clerkUserId: session.userId, email: session.email,
  })) {
    return json({ ok: false, error: SUSPENDED_ERROR,
      ...accountCounts(allow), status: "suspended", verified: true }, 403);
  }
  return json({ ...accountCounts(allow), verified: true });
}

export async function handleAccountPost(env, token, idem, { json }) {
  const session = await verifyClerkSession(env, token);
  const allow = await accountAllowance(env, session);
  const c = accountCounts(allow);
  // Suspension before idempotency, same as the licence path.
  if (await isUserSuspended(env.DB, {
    clerkUserId: session.userId, email: session.email,
  })) {
    return json({ ok: false, error: SUSPENDED_ERROR,
      ...c, status: "suspended", verified: true }, 403);
  }
  const seen = await env.DB.prepare(
    "SELECT key_hash FROM evidence_report_logs WHERE idempotency_key = ?"
  ).bind(idem).first();
  if (seen) {
    // Duplicate only when the log row belongs to one of THIS
    // account's allowance sources; another owner's key must not
    // swallow this report as a fake duplicate.
    const mine = new Set([
      ...(allow.pass ? ["pass:" + allow.pass.row.id] : []),
      ...(allow.sub ? ["sub:" + (allow.sub.row.stripe_subscription_id
        || allow.sub.row.id)] : []),
      ...(allow.licence ? [allow.licence.hash] : []),
    ]);
    // Pass source can move between retries (soonest-expiry row
    // used up, next pass takes over) — accept any pass row this
    // account owns, checked via the passes table.
    let owned = mine.has(seen.key_hash);
    if (!owned && typeof seen.key_hash === "string"
        && seen.key_hash.startsWith("pass:")) {
      const rows = await passesForAccount(env.DB, {
        clerkUserId: session.userId, email: session.email });
      owned = rows.some((r) => "pass:" + r.id === seen.key_hash);
    }
    if (!owned) {
      return json({ error: "idempotency_key already used by another account — generate a fresh one per report", ...c, verified: true }, 409);
    }
    return json({ ok: true, ...c, verified: true, duplicate: true });
  }
  // Pass first (expires soonest), then the Studio sub month.
  const source = allow.pass && allow.pass.remaining > 0 ? "pass"
    : allow.sub && allow.sub.remaining > 0 ? "subscription"
    : allow.licence && allow.licence.remaining > 0 ? "licence" : null;
  if (!source) {
    const error = allow.included === 0
      ? "no evidence reports included on this account — a Sample/Taster/Week Pro pass includes 1, Studio includes 10"
      : `evidence reports used up (${allow.used}/${allow.included}) — extra reports are not sold separately`;
    return json({ error, ...c, verified: true }, 403);
  }
  const ownerRef = source === "pass"
    ? "pass:" + allow.pass.row.id
    : source === "licence" ? allow.licence.hash
    : "sub:" + (allow.sub.row.stripe_subscription_id || allow.sub.row.id);
  const claimed = await env.DB.prepare(
    "INSERT OR IGNORE INTO evidence_report_logs (idempotency_key, key_hash, created_at) VALUES (?, ?, ?)"
  ).bind(idem, ownerRef, allow.now).run();
  if (!claimed.meta || claimed.meta.changes === 0) {
    const fresh = await accountAllowance(env, session);
    return json({ ok: true, ...accountCounts(fresh),
      verified: true, duplicate: true });
  }
  // Guarded increment: the WHERE re-checks the allowance so a
  // concurrent consume cannot overspend the last report. Losing
  // that race releases the idempotency claim (the report was NOT
  // recorded) and answers the honest exhausted counts.
  let updated;
  if (source === "pass") {
    updated = await env.DB.prepare(
      `UPDATE passes SET reports_used = reports_used + 1
       WHERE id = ? AND status = 'active' AND expires_at > ?
         AND reports_used < reports_included`
    ).bind(allow.pass.row.id, allow.now).run();
  } else if (source === "licence") {
    updated = await env.DB.prepare(
      `UPDATE licences SET reports_used = reports_used + 1
       WHERE key_hash = ? AND status = 'active' AND reports_used < ?`
    ).bind(allow.licence.hash, allow.licence.included).run();
  } else {
    updated = await env.DB.prepare(
      `UPDATE subscriptions
       SET reports_used_period = ?, reports_period_start = ?, updated_at = ?
       WHERE id = ? AND reports_used_period = ?
         AND COALESCE(reports_period_start, 0) = COALESCE(?, 0)`
    ).bind(allow.sub.used + 1, allow.sub.periodStart, allow.now,
      allow.sub.row.id, allow.sub.row.reports_used_period || 0,
      allow.sub.row.reports_period_start || null).run();
  }
  if (!updated.meta || updated.meta.changes === 0) {
    await env.DB.prepare(
      "DELETE FROM evidence_report_logs WHERE idempotency_key = ? AND key_hash = ?"
    ).bind(idem, ownerRef).run();
    const fresh = await accountAllowance(env, session);
    return json({
      error: `evidence reports used up (${fresh.used}/${fresh.included}) — extra reports are not sold separately`,
      ...accountCounts(fresh), verified: true,
    }, 403);
  }
  if (source === "pass") {
    allow.pass.used += 1; allow.pass.remaining -= 1;
    // pass.used is the aggregate across passes; the row's own
    // counter moves by one from its own value.
    allow.pass.row = { ...allow.pass.row,
      reports_used: (allow.pass.row.reports_used || 0) + 1 };
  } else if (source === "licence") {
    allow.licence.used += 1; allow.licence.remaining -= 1;
  } else {
    allow.sub.used += 1; allow.sub.remaining -= 1;
  }
  allow.used += 1;
  allow.remaining = Math.max(0, allow.included - allow.used);
  return json({ ok: true, ...accountCounts(allow),
    allowance_source: source, verified: true, duplicate: false });
}

