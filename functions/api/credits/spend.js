// POST /api/credits/spend — debit text-fetch credits after a run.
//
// The CLI calls this after a --fetch-text run that went past the
// tier's included cap (see wayback_social/credits_client.py).
// Body: {key, fetched, idempotency_key}
//   - key: the licence key that ran the search (DP1 or DP2 — the
//     spend is keyed on the D1 licences row, same as evidence-usage).
//   - fetched: how many post texts this run actually RECOVERED
//     (not attempts — a fetch that returns no text costs nothing;
//     the buyer is charged for what they got, which is also what
//     the CLI shows them as "text recovered for N").
//   - idempotency_key: one per run (CLI generates a UUID). A
//     retried POST with the same key returns duplicate:true and
//     never debits twice.
//
// SPEND RULE (functions/_lib/credits.js spendableDebit): only the
// excess over the tier's included fetch_text cap costs credits —
// 1 credit per extra fetch — and a spend never takes the balance
// below zero. The run already happened, so a shortfall is clamped
// and reported honestly ({shortfall}) rather than refused.
//
//   - No DB binding: 503 fail-closed — the CLI treats it as "not
//     recorded" and warns; the endpoint never pretends a debit
//     happened. Invalid key / missing fields: 400. Key valid but
//     no D1 row: 404. Licence not active: 403.
//   - Success: 200 {ok, debited, balance, included, fetched,
//     shortfall, duplicate, source: "server"}.
//   - The Clerk metadata mirror is updated best-effort after a
//     debit; D1 stays the authority and the next balance read
//     repairs any drift.
//
// PRIVACY: only the key hash, the counts and the balance move.
// No searched handles, no results.
import { keyHash } from "../../_lib/dp2.js";
import { verifyLicenceKey } from "../../_lib/verify-key.js";
import {
  FETCH_TEXT_INCLUDED, creditBalance, debitCredits,
  spendableDebit, syncCreditsMetadata,
} from "../../_lib/credits.js";
import { SUSPENDED_ERROR, suspensionForKey } from "../../_lib/suspension.js";
import { checkRateLimit } from "../../_lib/rate-limit.js";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function handlePost(request, env) {
  if (!env.DB) {
    return json({ error: "D1 database not configured yet (DB binding) — see docs/credits-ledger.md; the run's credits were NOT debited" }, 503);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid JSON" }, 400);
  }
  const key = (body && body.key ? String(body.key) : "").trim();
  if (!key) return json({ error: "licence key is required" }, 400);
  const idem = (body && body.idempotency_key ? String(body.idempotency_key) : "").trim();
  if (!idem) {
    return json({ error: "idempotency_key is required — generate one per run (uuid)" }, 400);
  }
  const fetched = Math.max(0, parseInt(body.fetched, 10) || 0);

  const check = await verifyLicenceKey(key, env);
  if (!check.valid) {
    if (check.unconfigured) return json({ error: check.reason + " — see docs/credits-ledger.md" }, 503);
    return json({ error: "Invalid key: " + check.reason }, 400);
  }
  const hash = await keyHash(key);
  const row = await env.DB.prepare(
    "SELECT tier, status, email FROM licences WHERE key_hash = ?"
  ).bind(hash).first();
  if (!row) {
    return json({ error: "no server record for this key — the key has no D1 licences row (dev keys need one; see docs/credits-ledger.md)" }, 404);
  }
  // Suspension (migration 0009): suspended licence/account is
  // refused with the suspended error; revoked keeps its message.
  if (row.status === "suspended" ||
      (await suspensionForKey(env.DB, hash, row.email)).suspended) {
    return json({ ok: false, error: SUSPENDED_ERROR }, 403);
  }
  if (row.status !== "active") {
    return json({ error: `licence ${row.status} — credits cannot be spent on this licence` }, 403);
  }
  let clerkUserId = null;
  try {
    const u = await env.DB.prepare(
      "SELECT clerk_user_id FROM users WHERE licence_key_hash = ?"
    ).bind(hash).first();
    clerkUserId = (u && u.clerk_user_id) || null;
  } catch (e) {
    if (!/no such table/i.test(e?.message || "")) throw e;
  }

  const included = FETCH_TEXT_INCLUDED[row.tier === "bundle" ? "studio" : row.tier]
    ?? FETCH_TEXT_INCLUDED.free;
  const balanceBefore = await creditBalance(env.DB, clerkUserId, row.email);
  const { debit, shortfall, excess } = spendableDebit(fetched, included, balanceBefore);
  if (debit === 0) {
    // Nothing to debit — inside the included cap, or no balance
    // and no excess. Idempotent by construction: a retry
    // recomputes the same 0.
    return json({
      ok: true, debited: 0, balance: balanceBefore, included, fetched,
      excess, shortfall, duplicate: false, source: "server",
      note: excess === 0
        ? "fetch was inside the tier's included cap — no credits spent"
        : "no credits to spend — the excess was not debited",
    });
  }
  // Atomic debit: balance check inside the INSERT, so concurrent
  // spends cannot both pass and drive the balance negative. On
  // insufficient (a racer spent first) recompute the clamped
  // debit from the fresh balance and retry once.
  let attempt = { debit, shortfall };
  let inserted = null;
  for (let i = 0; i < 2; i++) {
    inserted = await debitCredits(env.DB, {
      clerkUserId, email: row.email, amount: attempt.debit, kind: "spend",
      ref: idem, note: `text-fetch run: ${fetched} fetched, ${included} included, ${excess} excess`,
    });
    if (inserted.inserted || inserted.duplicate) break;
    const fresh = await creditBalance(env.DB, clerkUserId, row.email);
    attempt = spendableDebit(fetched, included, fresh);
    if (attempt.debit === 0) break;
  }
  const balance = await creditBalance(env.DB, clerkUserId, row.email);
  if (!inserted.inserted) {
    return json({
      ok: true, debited: 0, balance, included, fetched,
      excess, shortfall, duplicate: true, source: "server",
      note: "this run was already recorded — no second debit",
    });
  }
  if (clerkUserId) {
    const sync = await syncCreditsMetadata(env, clerkUserId, balance);
    if (!sync.ok) console.warn(`[credits-spend] metadata mirror not updated: ${sync.reason}`);
  }
  return json({
    ok: true, debited: attempt.debit, balance, included, fetched,
    excess, shortfall: attempt.shortfall, duplicate: false, source: "server",
  });
}

export async function onRequest(context) {
  const { request, env } = context;
  const limited = await checkRateLimit(env, request,
    { tier: "free", source: "anonymous" }, undefined, "auth");
  if (limited) return json({ error: limited.body.error }, 429);
  try {
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    return await handlePost(request, env);
  } catch (e) {
    if (e && e.status) return json({ error: e.message }, e.status);
    return json({ error: "credits-spend failed: " + (e && e.message ? e.message : String(e)) }, 500);
  }
}
