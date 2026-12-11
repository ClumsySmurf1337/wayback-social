// GET/POST /api/trial — the free 7-day trial + pass state (#34).
//
// POST (signed in): start the trial — 7 days of Starter caps, no
// evidence reports, one per account ever, no card, lapses to free
// (nothing auto-renews, nothing auto-charges). The pass row in D1
// is the entitlement (functions/_lib/passes.js, migration 0007);
// no licence key is minted. A second request — same account, or a
// new account with the same email — is 409 with the prior pass
// state, never a second trial.
// GET (signed in): current pass state (trial or paid pass) +
// whether the free trial is still available to this account.
// Guest paid passes are claimed onto the account on either verb
// (email match), same pattern as subscriptions/credits.
//
// AUTH: Authorization: Bearer <Clerk session token>, verified via
// _lib/clerk-session.js. No token: 401. Suspended account
// (migration 0009): 403 on both verbs. No D1 binding: 503.
// Migration 0007 not applied: POST 503 naming the migration (a
// trial must never be promised without the row); GET degrades to
// pass:null with the same note.
// PRIVACY: only the account's own pass state. No handles/results.
import { verifyClerkSession, bearerToken } from "../_lib/clerk-session.js";
import { SUSPENDED_ERROR, isUserSuspended } from "../_lib/suspension.js";
import {
  PassesTableMissing, activePass, claimPasses, passState,
  passesForAccount, startTrial,
} from "../_lib/passes.js";
import { checkRateLimit } from "../_lib/rate-limit.js";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function stateFor(env, session) {
  await claimPasses(env.DB, { clerkUserId: session.userId, email: session.email });
  const rows = await passesForAccount(env.DB, {
    clerkUserId: session.userId, email: session.email,
  });
  const live = await activePass(env.DB, {
    clerkUserId: session.userId, email: session.email,
  });
  return {
    pass: passState(live),
    trial_available: !rows.some((r) => r.kind === "trial"),
  };
}

export async function onRequest(context) {
  const { request, env } = context;
  const limited = await checkRateLimit(env, request,
    { tier: "free", source: "anonymous" }, undefined, "auth");
  if (limited) return json({ error: limited.body.error }, 429);
  try {
    if (request.method !== "GET" && request.method !== "POST") {
      return json({ error: "method not allowed" }, 405);
    }
    if (!env || !env.DB) {
      return json({ error: "D1 database not configured yet (DB binding) — see docs/clerk-auth.md §4" }, 503);
    }
    const token = bearerToken(request);
    if (!token) return json({ error: "sign in first — the trial needs your account" }, 401);
    const session = await verifyClerkSession(env, token);

    if (await isUserSuspended(env.DB, {
      clerkUserId: session.userId, email: session.email,
    })) {
      return json({ ok: false, error: SUSPENDED_ERROR }, 403);
    }

    if (request.method === "GET") {
      return json({ ok: true, ...(await stateFor(env, session)) });
    }

    // POST: start the trial.
    await claimPasses(env.DB, { clerkUserId: session.userId, email: session.email });
    let result;
    try {
      result = await startTrial(env.DB, {
        clerkUserId: session.userId, email: session.email,
      });
    } catch (e) {
      if (e instanceof PassesTableMissing) return json({ error: e.message }, 503);
      throw e;
    }
    if (!result.ok) {
      return json({
        ok: false,
        error: "This account has already had its free trial — one per account, ever. "
          + "The $0.50 Sample pass or a Starter pack picks up where it left off.",
        pass: passState(result.pass),
        trial_available: false,
      }, 409);
    }
    return json({
      ok: true,
      pass: passState(result.pass),
      trial_available: false,
      note: "7 days of Starter caps, no card taken. When it ends your account "
        + "drops back to Free — nothing renews and nothing is charged.",
    });
  } catch (e) {
    if (e && e.status) return json({ error: e.message }, e.status);
    return json({ error: "trial failed: " + (e && e.message ? e.message : String(e)) }, 500);
  }
}
