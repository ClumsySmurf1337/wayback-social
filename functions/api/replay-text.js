// POST /api/replay-text — recover one post's text from its
// archived capture (audit 2026-12-15 §2.1: the web spend point
// for the fetch_text cap + credits top-up).
//
// Body: {s, ts, u, x, run_id} — s/ts/u/x are the same opaque
// snapshot coordinates as /api/snapshot (upstream chosen by
// code from snapshot.js's fixed table; no source is named in
// any response). run_id identifies the search run the fetch
// belongs to: the tier's included fetch_text cap applies per
// run, counted server-side in replay_runs (lazy table).
//
// Charging (terms: 1 credit = 1 recovered text past the cap,
// no text = no charge):
//   - no text in the capture -> 200 {recovered:false}, no debit
//   - inside the run's included cap -> text, debit 0
//   - past it -> 1 credit debited from the account/licence
//     ledger BEFORE the text is returned; balance 0 -> 402 and
//     the text is withheld (never given away, never clamped)
//   - admin grant -> unlimited, debit 0
//   - anonymous free -> included 2/run, then 402 sign-in prompt
//     (credits need an account or licence to debit)
import { upstreamFor, readCapped } from "./snapshot.js";
import { resolveTier } from "../_lib/tier.js";
import { checkRateLimit } from "../_lib/rate-limit.js";
import { extractPostText, extractTitle, chargeForFetch } from "../_lib/replay-text.js";
import { creditBalance, debitCredits, syncCreditsMetadata } from "../_lib/credits.js";
import { SUSPENDED_ERROR } from "../_lib/suspension.js";

const TIMEOUT_MS = 25_000;
const MAX_BYTES = 4 * 1024 * 1024;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json",
      "cache-control": "no-store" } });
}

async function sha256Hex(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function ensureRunTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS replay_runs (
    run_id TEXT NOT NULL, owner_key TEXT NOT NULL,
    recovered INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL,
    PRIMARY KEY (run_id, owner_key))`).run();
}

/** Atomically reserve the next recovered slot in this run.
 * Returns the count BEFORE this fetch. */
async function reserveSlot(db, runId, ownerKey) {
  await ensureRunTable(db);
  const now = Math.floor(Date.now() / 1000);
  const row = await db.prepare(
    `INSERT INTO replay_runs (run_id, owner_key, recovered, updated_at)
     VALUES (?, ?, 1, ?)
     ON CONFLICT(run_id, owner_key) DO UPDATE
       SET recovered = recovered + 1, updated_at = excluded.updated_at
     RETURNING recovered`
  ).bind(runId, ownerKey, now).first();
  return Math.max(0, ((row && row.recovered) || 1) - 1);
}

async function releaseSlot(db, runId, ownerKey) {
  try {
    await db.prepare(
      `UPDATE replay_runs SET recovered = MAX(0, recovered - 1)
       WHERE run_id = ? AND owner_key = ?`
    ).bind(runId, ownerKey).run();
  } catch (e) { /* best effort */ }
}

function rawUpstream(s, ts, u, x) {
  const up = upstreamFor(s, ts, u, x);
  if (!up) return null;
  // Raw capture (no archive toolbar) where the source supports it.
  if (s === "1") return up.replace(`/web/${ts}/`, `/web/${ts}id_/`);
  if (s === "2") return up.replace("/wayback/", "/noFrame/replay/");
  return up;
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== "POST") return json({ error: "POST only" }, 405);
  let body;
  try { body = await request.json(); } catch { return json({ error: "invalid JSON" }, 400); }
  const s = String(body?.s || ""), ts = String(body?.ts || "");
  const u = String(body?.u || ""), x = String(body?.x || "");
  const runId = String(body?.run_id || "").trim().slice(0, 80);
  if (!runId) return json({ error: "run_id is required — one per search run" }, 400);
  const upstream = rawUpstream(s, ts, u, x);
  if (!upstream) return json({ error: "That snapshot link is incomplete." }, 400);
  if (s === "4") {
    // Index-record captures carry no post body to recover.
    return json({ ok: true, recovered: false, debited: 0,
      note: "This capture is an index record — no post text to recover. No charge." });
  }
  const tierInfo = await resolveTier(env, request);
  if (tierInfo.flag === "account_suspended" || tierInfo.flag === "licence_suspended") {
    return json({ ok: false, error: SUSPENDED_ERROR }, 403);
  }
  const limited = await checkRateLimit(env, request, tierInfo, null, "snapshot");
  if (limited) return json({ error: limited.body.error }, 429);
  if (!env.DB) {
    return json({ error: "Text fetch is unavailable right now — metering storage is not configured. No charge." }, 503);
  }

  let res;
  try {
    res = await fetch(upstream, {
      headers: { "User-Agent": "ArchiveCheck/1.0 (+https://archivecheck.northforgelabs.dev)",
        Accept: "text/html,text/plain,*/*" },
      redirect: "follow",
      signal: typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(TIMEOUT_MS) : undefined,
    });
  } catch (e) {
    return json({ ok: true, recovered: false, debited: 0,
      note: "The index didn't answer for this capture — try again in a minute. No charge." });
  }
  if (!res.ok) {
    return json({ ok: true, recovered: false, debited: 0,
      note: "That capture couldn't be loaded — no text recovered, no charge." });
  }
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (!ct.includes("text/html") && !ct.includes("text/plain")) {
    return json({ ok: true, recovered: false, debited: 0,
      note: "That capture isn't a text page — no text recovered, no charge." });
  }
  // #147: never silently slice — a truncated capture is partial,
  // and both the no-text and recovered answers must say so.
  const capped = await readCapped(res, MAX_BYTES);
  const html = new TextDecoder("utf-8", { fatal: false }).decode(capped.bytes);
  const partial = capped.incomplete;
  const text = extractPostText(html);
  if (!text) {
    return json({ ok: true, recovered: false, debited: 0,
      partial, capture_truncated: partial,
      note: partial
        ? "No post text in the part of this capture we could load — the capture is incomplete/truncated, so the text may be in the missing part. No charge."
        : "No post text in this capture (login wall or empty shell) — no charge." });
  }

  // Text exists: meter it. Owner identity for the run counter
  // and the credit ledger.
  const clerkUserId = tierInfo.clerkUserId || null;
  const email = tierInfo.email || tierInfo.licenceEmail || null;
  let ownerKey;
  if (clerkUserId) ownerKey = "clerk:" + clerkUserId;
  else if (tierInfo.licenceKeyHash) ownerKey = "lic:" + tierInfo.licenceKeyHash;
  else {
    const ip = request.headers.get("cf-connecting-ip") || "anon";
    ownerKey = "ip:" + (await sha256Hex(ip)).slice(0, 24);
  }
  const included = tierInfo.caps.fetch_text;
  let before;
  try {
    before = await reserveSlot(env.DB, runId, ownerKey);
  } catch (e) {
    return json({ error: "Text fetch metering failed — no charge, try again." }, 503);
  }
  let balance = null;
  if (!tierInfo.admin && before >= included && (clerkUserId || email)) {
    try { balance = await creditBalance(env.DB, clerkUserId, email); }
    catch (e) { balance = 0; }
  }
  const charge = chargeForFetch({
    recoveredInRun: before, included, balance: balance || 0,
    admin: !!tierInfo.admin });
  if (charge.kind === "blocked") {
    await releaseSlot(env.DB, runId, ownerKey);
    return json({ ok: false, recovered: false, debited: 0,
      error: (clerkUserId || email)
        ? `Included text fetches for this search are used up (${included} on ${tierInfo.tier}) and your credit balance is 0. Add the $15 top-up (500 credits, never expire) on Pricing to keep fetching.`
        : `Free includes ${included} text fetches per search. Sign in with a plan or credits to fetch more.`,
      included, fetched_in_run: before, balance: balance || 0,
      tier: tierInfo.tier }, 402);
  }
  let debited = 0;
  if (charge.kind === "credit") {
    const ref = `replay:${runId}:${before + 1}:${ownerKey.slice(0, 32)}`;
    const inserted = await debitCredits(env.DB, {
      clerkUserId, email, amount: 1, kind: "spend", ref,
      note: `web replay-text past included cap (${included} included, run ${runId.slice(0, 12)})`,
    });
    if (inserted.insufficient) {
      // A concurrent fetch spent the last credit first.
      await releaseSlot(env.DB, runId, ownerKey);
      return json({ ok: false, recovered: false, debited: 0,
        error: "Your credit balance is 0. Add the $15 top-up (500 credits, never expire) on Pricing to keep fetching.",
        included, fetched_in_run: before, balance: 0,
        tier: tierInfo.tier }, 402);
    }
    if (!inserted.inserted) {
      // Same slot already debited (retry) — text already paid for.
      debited = 0;
    } else {
      debited = 1;
      balance = await creditBalance(env.DB, clerkUserId, email);
      if (clerkUserId) {
        const sync = await syncCreditsMetadata(env, clerkUserId, balance);
        if (!sync.ok) console.warn(`[replay-text] metadata mirror: ${sync.reason}`);
      }
    }
  }
  return json({ ok: true, recovered: true, text,
    partial, capture_truncated: partial,
    ...(partial ? { note: "Recovered from a partial capture — the capture was incomplete/truncated, so this text may not be the whole post." } : {}),
    title: extractTitle(html),
    tier: tierInfo.tier, included,
    fetched_in_run: before + 1,
    included_left: charge.includedLeft,
    debited, balance,
    charge: charge.kind });
}
