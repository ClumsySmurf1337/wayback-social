// POST /api/clerk-webhook — Clerk (Svix) webhook -> D1 users sync.
// Setup + dashboard steps: docs/clerk-webhook.md.
//
// Flow:
//   1. Fail closed: no CLERK_WEBHOOK_SECRET (or _SANDBOX for the
//      staging endpoint) -> 503, nothing processed. Bad Svix
//      signature -> 401. POST only.
//   2. Idempotent: the svix-id is claimed in clerk_webhook_events
//      before processing; a redelivery (Svix retries reuse the id)
//      is 200 {duplicate:true}. If processing throws, the claim is
//      deleted and the answer is 500 so Svix retries for real.
//   3. user.created / user.updated upsert the users row (email
//      only — tier, licence_key_hash and suspension status are
//      NEVER touched here; entitlement lives in licences /
//      subscriptions / passes, suspension in admin actions).
//      user.deleted soft-deletes: deleted_at is set, the row and
//      its history stay.
//   4. Out-of-order guard: clerk_updated_at stores the newest
//      Clerk timestamp applied (data.updated_at, event timestamp
//      for deletions). An older event never overwrites the row —
//      a late user.created cannot resurrect a deleted user, a
//      stale user.updated cannot clobber a newer email. A NEWER
//      created/updated after a deletion clears deleted_at
//      (account recreated).
//   5. Unknown event types are 200 {ignored} (still deduped), so
//      subscribing to extra events in the dashboard is harmless.
//
// Env: CLERK_WEBHOOK_SECRET (whsec_... from the Clerk Dashboard
// endpoint page), CLERK_WEBHOOK_SECRET_SANDBOX (optional, staging
// instance endpoint). D1 binding: DB. Migration 0012 adds the
// columns/table; they are also lazily ensured below so deploying
// before the migration cannot break sync.
import { verifySvixSignature } from "../_lib/svix-signature.js";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json" },
  });
}

// Lazy schema ensure, once per DB binding (pack_uploads precedent).
const schemaReady = new WeakSet();
async function ensureSchema(db) {
  if (schemaReady.has(db)) return;
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS clerk_webhook_events (
       svix_id TEXT PRIMARY KEY, event_type TEXT NOT NULL,
       received_at INTEGER NOT NULL)`).run();
  for (const col of ["deleted_at INTEGER", "clerk_updated_at INTEGER"]) {
    try {
      await db.prepare(`ALTER TABLE users ADD COLUMN ${col}`).run();
    } catch (err) {
      if (!/duplicate column/i.test(String(err?.message || err))) throw err;
    }
  }
  schemaReady.add(db);
}

/** Primary email from a Clerk user object ("" when none). */
export function primaryEmail(data) {
  const list = Array.isArray(data?.email_addresses) ? data.email_addresses : [];
  const usable = (e) => e && e.email_address
    && (!e.verification || e.verification.status === "verified");
  const primary = list.find((e) => e?.id && e.id === data.primary_email_address_id);
  return (usable(primary) ? primary : list.find(usable))?.email_address || "";
}

async function upsertUser(db, data, eventTsMs) {
  const clerkMs = Number(data.updated_at) || eventTsMs;
  const nowS = Math.floor(Date.now() / 1000);
  const createdS = data.created_at ? Math.floor(Number(data.created_at) / 1000) : nowS;
  const res = await db.prepare(
    `INSERT INTO users (clerk_user_id, email, tier, created_at, updated_at,
                        deleted_at, clerk_updated_at)
     VALUES (?, ?, 'free', ?, ?, NULL, ?)
     ON CONFLICT(clerk_user_id) DO UPDATE SET
       email = CASE WHEN excluded.email <> '' THEN excluded.email ELSE users.email END,
       deleted_at = NULL,
       clerk_updated_at = excluded.clerk_updated_at,
       updated_at = excluded.updated_at
     WHERE users.clerk_updated_at IS NULL
        OR users.clerk_updated_at <= excluded.clerk_updated_at`)
    .bind(data.id, primaryEmail(data), createdS, nowS, clerkMs).run();
  return (res?.meta?.changes ?? 0) > 0;
}

async function softDeleteUser(db, data, eventTsMs) {
  const nowS = Math.floor(Date.now() / 1000);
  // Tombstone upsert: the user may never have linked a licence, so
  // the row might not exist yet. Guard stops a stale deletion from
  // marking a row that a newer event already updated/recreated.
  const res = await db.prepare(
    `INSERT INTO users (clerk_user_id, email, tier, created_at, updated_at,
                        deleted_at, clerk_updated_at)
     VALUES (?, ?, 'free', ?, ?, ?, ?)
     ON CONFLICT(clerk_user_id) DO UPDATE SET
       deleted_at = excluded.deleted_at,
       clerk_updated_at = excluded.clerk_updated_at,
       updated_at = excluded.updated_at
     WHERE users.clerk_updated_at IS NULL
        OR users.clerk_updated_at <= excluded.clerk_updated_at`)
    .bind(data.id, primaryEmail(data), nowS, nowS, nowS, eventTsMs).run();
  return (res?.meta?.changes ?? 0) > 0;
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== "POST") return json({ error: "POST only" }, 405);
  const secrets = [env.CLERK_WEBHOOK_SECRET, env.CLERK_WEBHOOK_SECRET_SANDBOX]
    .filter(Boolean);
  if (secrets.length === 0) {
    return json({ error: "CLERK_WEBHOOK_SECRET not configured" }, 503);
  }
  if (!env.DB) return json({ error: "D1 binding DB not configured" }, 503);
  let rawBody;
  try {
    rawBody = await request.text();
  } catch {
    return json({ error: "could not read request body" }, 400);
  }
  const check = verifySvixSignature(rawBody, request.headers, secrets);
  if (!check.ok) return json({ error: `invalid signature: ${check.reason}` }, 401);
  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return json({ error: "invalid JSON" }, 400);
  }
  const svixId = request.headers.get("svix-id");
  const type = event?.type || "";
  const data = event?.data || {};
  const eventTsMs = Number(event?.timestamp) || Date.now();
  try {
    await ensureSchema(env.DB);
    const claim = await env.DB.prepare(
      "INSERT OR IGNORE INTO clerk_webhook_events (svix_id, event_type, received_at) VALUES (?, ?, ?)")
      .bind(svixId, type, Math.floor(Date.now() / 1000)).run();
    if ((claim?.meta?.changes ?? 0) === 0) {
      return json({ ok: true, duplicate: true, svix_id: svixId });
    }
    try {
      if ((type === "user.created" || type === "user.updated") && data.id) {
        const applied = await upsertUser(env.DB, data, eventTsMs);
        return json({ ok: true, type, applied, ...(applied ? {} : { stale: true }) });
      }
      if (type === "user.deleted" && data.id) {
        const applied = await softDeleteUser(env.DB, data, eventTsMs);
        return json({ ok: true, type, applied, ...(applied ? {} : { stale: true }) });
      }
      return json({ ok: true, ignored: type || "unknown" });
    } catch (err) {
      // Release the claim so the Svix retry is processed, not deduped.
      await env.DB.prepare("DELETE FROM clerk_webhook_events WHERE svix_id = ?")
        .bind(svixId).run().catch(() => {});
      throw err;
    }
  } catch (err) {
    console.warn(`[clerk-webhook] ${type} failed: ${err?.message || err}`);
    return json({ error: `webhook failed: ${err?.message || err}` }, 500);
  }
}
