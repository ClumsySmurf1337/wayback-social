// POST /api/stripe-webhook — Stripe webhook -> licence minting.
// Stripe -> D1 (licences + webhook_events) -> Resend email with the key.
//
// Flow (see docs/stripe-vs-clerk.md §7 and docs/stripe-webhook.md):
//   1. Verify Stripe-Signature: HMAC-SHA256 over "t.rawBody" with
//      the endpoint secret (STRIPE_WEBHOOK_SECRET, or the sandbox
//      one for sandbox events). Stripe's scheme, NOT Paddle's
//      (Paddle signs "ts:rawBody" and uses a different header) and
//      NOT RSA (that is Paddle Classic). Header:
//      "t=<unix ts>,v1=<hex>[,v1=<hex>]"; 5-minute tolerance;
//      constant-time compare; never accept an unsigned event.
//      Deviation from the Paddle webhook, deliberate: a bad
//      signature is 400 here (Paddle returns 401). Stripe retries
//      any non-2xx the same way, so the code is the same either way.
//   2. checkout.session.completed -> resolve the tier, mint a DP2
//      (Ed25519) licence key, store its hash in D1, email the key.
//      Email NEVER blocks the purchase (shared helper in
//      functions/_lib/licence-email.js — same as Paddle): a missing
//      RESEND_API_KEY or a Resend 4xx/5xx returns 200 with
//      email_sent:false + a logged warning. A Stripe retry cannot
//      re-send the key — only its hash is stored — so a failed
//      email needs a manual re-issue (new key, see
//      docs/email-setup.md §5).
//   3. Tier resolution, in order (never a guessed tier):
//      a. session.metadata.tier — the Payment Link's metadata is
//         copied onto the Checkout Session by Stripe, and all five
//         live links carry it (docs/stripe-vs-clerk.md §7).
//         "bundle" maps to "studio" (a bundle purchase mints a
//         Studio key, same as Paddle); "topup" is a text-fetch
//         top-up, NOT a licence — it credits 500 text-fetch credits
//         to the buyer's account (functions/_lib/credits.js,
//         migration 0008; see docs/credits-ledger.md). No key is
//         minted and no licence email is sent for a top-up —
//         Stripe sends its own receipt and the dashboard shows the
//         balance.
//      b. Line items via the Stripe API (GET /v1/checkout/sessions/
//         {id}/line_items, STRIPE_SECRET_KEY) -> price id ->
//         STRIPE_PRICE_IDS env map. Only used when the metadata
//         tier is missing or unknown.
//      c. Neither yields a tier -> 400 with the price id in the
//         log, never a minted key for the wrong pack.
//   4. charge.refunded -> revoke by stripe_payment_intent (and
//      reverse a top-up's credits, up to the current balance —
//      see reverseTopupByPaymentIntent in ../_lib/credits.js);
//      checkout.session.async_payment_failed -> revoke by
//      stripe_session_id. A refund with no matching licence (a
//      purchase made before the webhook, or a non-ArchiveCheck
//      charge) is 200 + revoked:0, never an error — Stripe would
//      retry a 500 forever and there is nothing to retry.
//   5. Idempotent: event_id in webhook_events + UNIQUE
//      stripe_session_id. A duplicate delivery never mints twice
//      and never re-emails.
//   6. Subscriptions (issue #33, _lib/subscription.js +
//      migration 0006): checkout.session.completed with
//      mode=subscription links the subscription row to the Clerk
//      account (session metadata clerk_user_id, or the Payment
//      Link's client_reference_id; guest checkout stores the
//      email for claim-on-sign-in) — no licence key is minted for
//      a subscription, the row is the entitlement.
//      customer.subscription.created/updated/deleted upsert the
//      row; invoice.payment_succeeded activates + grants monthly
//      credits + resets the Studio reports month;
//      invoice.payment_failed sets past_due + 7-day grace;
//      charge.dispute.created (chargeback) revokes the licence
//      and ends subscription entitlement immediately. A missing
//      subscriptions table is a 500 so Stripe retries once
//      migration 0006 is applied.
//   7. Trial/sample passes (issue #34, _lib/passes.js + migration
//      0007): checkout.session.completed with metadata.kind in
//      sample|taster|week_pro grants a time-limited pass row (the
//      kind defines tier/duration/reports; no licence key, no
//      email — Stripe receipt + dashboard). Sample/Taster are
//      once per account: a second purchase is refused at grant
//      (200 + note; the charge needs a manual refund — never a
//      silently doubled pass). charge.refunded /
//      charge.dispute.created revoke the pass by payment intent;
//      async_payment_failed revokes by session. A missing passes
//      table on grant is a 500 so Stripe retries once 0007 lands.
//   8. Stripe wants 200 within ~5s — every branch answers fast
//      and never throws (errors are logged + 500 so Stripe retries).
//
// Env (Pages secrets / vars — never in the repo):
//   STRIPE_WEBHOOK_SECRET, STRIPE_WEBHOOK_SECRET_SANDBOX (optional),
//   STRIPE_SECRET_KEY (to fetch line items / the buyer email when
//     the session payload lacks them; test key for sandbox proof,
//     live key for production),
//   STRIPE_PRICE_IDS (JSON: {"price_...": "starter", ...}),
//   LICENCE_ED25519_PRIVATE_KEY (PKCS#8 PEM),
//   RESEND_API_KEY, RESEND_FROM (e.g. "ArchiveCheck <licences@deletedproof.northforgelabs.dev>"),
//   APP_URL (e.g. https://deletedproof.northforgelabs.dev — the "verify it" link).
// D1 binding: DB (wayback-social-licences).
//
// Migration tolerance: the Stripe columns (stripe_customer_id
// from 0004; stripe_session_id / stripe_payment_intent /
// stripe_price_id from 0005) may not exist yet — the insert falls
// back to the 0001 column set and the refund lookups answer
// honestly instead of crashing. Purchases keep working; refunds
// cannot be linked until the migrations are applied (the row is
// still stored, just without the Stripe identifiers).
import { mintKey, keyHash } from "../_lib/dp2.js";
import { sendLicenceEmail, sendTopupReceiptEmail } from "../_lib/licence-email.js";
import { alertWebhookProblem } from "../_lib/alert-email.js";
import { verifyStripeSignature } from "../_lib/stripe-signature.js";
import { resolveTier, tierSeats } from "../_lib/stripe-tier.js";
import {
  CREDITS_PER_TOPUP, creditBalance, insertCredit,
  findClerkUserIdByEmail, syncCreditsMetadata,
  reverseTopupByPaymentIntent,
} from "../_lib/credits.js";
import {
  SubscriptionsTableMissing, applyInvoiceFailed, applyInvoicePaid,
  cancelSubscriptionsForCustomer, clerkUserIdFromSession,
  findSubscription, linkUser, subscriptionFieldsFromStripe,
  upsertSubscription,
} from "../_lib/subscription.js";
import {
  PAID_PASS_KINDS, PassesTableMissing, grantPass, passState,
  revokePassByPaymentIntent, revokePassBySession,
} from "../_lib/passes.js";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Buyer email: session payload first, then the Stripe API. */
export async function buyerEmail(session, env) {
  const fromDetails = session?.customer_details?.email;
  if (typeof fromDetails === "string" && fromDetails.includes("@")) return fromDetails;
  const fromSession = session?.customer_email;
  if (typeof fromSession === "string" && fromSession.includes("@")) return fromSession;
  const customerId = session?.customer;
  const secret = env.STRIPE_SECRET_KEY || "";
  if (customerId && secret) {
    try {
      const res = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
        headers: { Authorization: "Basic " + btoa(secret + ":") },
      });
      if (res.ok) {
        const body = await res.json().catch(() => ({}));
        const email = body?.email;
        if (typeof email === "string" && email.includes("@")) return email;
      }
    } catch {
      // fall through to null — the caller reports the missing email
    }
  }
  return null;
}

function isNoSuchColumn(err) {
  return /no such column/i.test(err?.message || "");
}

async function insertLicence(db, row) {
  const now = row.createdAt;
  try {
    await db.prepare(
      `INSERT INTO licences (key_prefix, key_hash, scheme, tier, email,
        stripe_session_id, stripe_customer_id, stripe_payment_intent, stripe_price_id,
        seats, reports_used, status, created_at)
       VALUES (?, ?, 'DP2', ?, ?, ?, ?, ?, ?, ?, 0, 'active', ?)`)
      .bind(row.keyPrefix, row.keyHash, row.tier, row.email, row.sessionId,
        row.customerId, row.paymentIntent, row.priceId, row.seats, now).run();
    return { stripeColumns: true };
  } catch (e) {
    if (!isNoSuchColumn(e)) throw e;
    // Migrations 0004/0005 not applied yet — store the core row
    // (refunds cannot be linked until they are; logged by caller).
    await db.prepare(
      `INSERT INTO licences (key_prefix, key_hash, scheme, tier, email,
        seats, reports_used, status, created_at)
       VALUES (?, ?, 'DP2', ?, ?, ?, 0, 'active', ?)`)
      .bind(row.keyPrefix, row.keyHash, row.tier, row.email, row.seats, now).run();
    return { stripeColumns: false };
  }
}

async function revokeWhere(db, column, value) {
  let rows;
  try {
    rows = await db.prepare(
      `SELECT key_prefix, tier FROM licences WHERE ${column} = ? AND status = 'active'`)
      .bind(value).all();
  } catch (e) {
    if (isNoSuchColumn(e)) {
      return { attempted: false, revoked: 0, reason: `licences.${column} column missing — apply migrations/0004_stripe_customer.sql + migrations/0005_stripe_purchase.sql` };
    }
    throw e;
  }
  const found = rows?.results || [];
  if (found.length > 0) {
    await db.prepare(
      `UPDATE licences SET status = 'revoked', revoked_at = ? WHERE ${column} = ? AND status = 'active'`)
      .bind(new Date().toISOString(), value).run();
  }
  return { attempted: true, revoked: found.length, keyPrefixes: found.map((r) => r.key_prefix) };
}

async function recordEvent(db, eventId, eventType) {
  await db.prepare("INSERT OR IGNORE INTO webhook_events (event_id, event_type, received_at) VALUES (?, ?, ?)")
    .bind(eventId, eventType, new Date().toISOString()).run();
}

/** Credit a $15 text-fetch top-up: +500 credits on the buyer's
 * account (issue #32). The buyer is found by email; the Clerk
 * user id is attached when the buyer has a linked account, else
 * the row stays email-keyed until the balance endpoint claims it.
 * No licence key; a top-up receipt email confirms the new balance
 * (sendTopupReceiptEmail, never blocks). The metadata mirror is updated
 * best-effort; D1 is the authority either way. */
async function creditTopup(db, env, eventId, session) {
  const sessionId = session?.id;
  const email = await buyerEmail(session, env);
  if (!email) {
    return { status: 500, body: { error: "buyer email not found — check the Checkout Session customer_details / STRIPE_SECRET_KEY" } };
  }
  // Signed-in checkout carries the Clerk id directly (zero-paste);
  // guest checkout falls back to the linked-account email lookup.
  const clerkUserId = clerkUserIdFromSession(session)
    || await findClerkUserIdByEmail(db, email);
  let inserted;
  try {
    inserted = await insertCredit(db, {
      clerkUserId, email, delta: CREDITS_PER_TOPUP, kind: "topup",
      ref: sessionId, sessionId,
      paymentIntent: session?.payment_intent || null,
      note: `Text-fetch top-up $${15} — ${CREDITS_PER_TOPUP} credits`,
    });
  } catch (e) {
    if (/no such table/i.test(e?.message || "")) {
      // Migration 0008 not applied — 500 so Stripe retries and
      // the credit lands once it is.
      return { status: 500, body: { error: "credit_ledger table missing — apply migrations/0008_credit_ledger.sql" } };
    }
    throw e;
  }
  const balance = await creditBalance(db, clerkUserId, email);
  // Receipt email only on a fresh credit — a duplicate delivery
  // must not re-email. Failure never blocks (credits are banked).
  const mail = inserted.inserted
    ? await sendTopupReceiptEmail(env, {
        email, credits: CREDITS_PER_TOPUP, balance, appUrl: env.APP_URL })
    : { sent: false, reason: "duplicate delivery — receipt already sent" };
  if (inserted.inserted && !mail.sent) {
    console.warn(`[stripe-webhook] top-up credited for ${email} but receipt email NOT sent: ${mail.reason}`);
  }
  if (clerkUserId) {
    const sync = await syncCreditsMetadata(env, clerkUserId, balance);
    if (!sync.ok) console.warn(`[stripe-webhook] top-up credited but metadata mirror not updated: ${sync.reason}`);
  }
  return {
    status: 200,
    body: {
      ok: true, credited: CREDITS_PER_TOPUP, balance,
      duplicate: !inserted.inserted, email, email_sent: mail.sent,
      ...(mail.sent ? {} : { email_error: mail.reason }),
      ...(clerkUserId ? { clerk_user_id: clerkUserId } : { claimed: false, note: "no linked Clerk account yet — credits are held by email and claimed on sign-in" }),
      stripe_session_id: sessionId,
    },
  };
}

/** checkout.session.completed with mode=subscription: link the
 * subscription row to the buyer. No licence key, no licence
 * email — Stripe sends the receipt and the dashboard reads the
 * row. Credits + the reports month arrive with the first
 * invoice.payment_succeeded, never here (no double grant). */
async function handleSubscriptionCheckout(db, env, session, resolved) {
  const stripeSubscriptionId = typeof session?.subscription === "string"
    ? session.subscription : session?.subscription?.id || null;
  if (!stripeSubscriptionId) {
    return { status: 400, body: { error: "subscription checkout session has no subscription id" } };
  }
  const email = await buyerEmail(session, env);
  if (!email) {
    return { status: 500, body: { error: "buyer email not found — check the Checkout Session customer_details / STRIPE_SECRET_KEY" } };
  }
  const clerkUserId = clerkUserIdFromSession(session);
  const existing = await findSubscription(db, stripeSubscriptionId);
  const paid = ["paid", "no_payment_required"].includes(session?.payment_status);
  let row;
  try {
    row = await upsertSubscription(db, {
      clerkUserId, email,
      stripeCustomerId: typeof session?.customer === "string" ? session.customer : null,
      stripeSubscriptionId,
      stripePriceId: (existing && existing.stripe_price_id)
        || resolved.priceId || session?.metadata?.price_id || null,
      // Existing row (subscription/invoice events landed first,
      // or this checkout is a redelivery after a plan change /
      // cancellation) is authoritative for tier/period/status:
      // checkout values must not downgrade an upgrade or
      // resurrect a canceled/past_due subscription to active.
      tier: existing ? existing.tier : resolved.tier,
      billingPeriod: existing ? existing.billing_period
        : resolved.period || "month",
      status: existing && existing.status !== "incomplete"
        ? existing.status
        : paid ? "active" : "incomplete",
      currentPeriodEnd: existing ? existing.current_period_end : null,
      cancelAtPeriodEnd: existing ? !!existing.cancel_at_period_end : false,
      graceUntil: existing ? existing.grace_until : null,
    });
  } catch (e) {
    if (e instanceof SubscriptionsTableMissing) {
      return { status: 500, body: { error: e.message } };
    }
    throw e;
  }
  const linked = await linkUser(db, { clerkUserId, email, tier: resolved.tier });
  return {
    status: 200,
    body: {
      ok: true, subscription: true, tier: row.tier,
      billing_period: row.billing_period, status: row.status,
      stripe_subscription_id: stripeSubscriptionId,
      ...(clerkUserId
        ? { clerk_user_id: clerkUserId, linked }
        : { claimed: false, note: "guest checkout — subscription held by email, claimed on sign-in with that email" }),
    },
  };
}

/** checkout.session.completed for a paid pass (metadata.kind in
 * sample|taster|week_pro, issue #34): grant the time-limited
 * pass row. The kind defines tier/duration/reports (passes.js
 * PASS_DEFS) — metadata.tier is informational and never overrides
 * it, so a mislabelled link cannot mint the wrong entitlement.
 * No licence key, no licence email, and deliberately NO linkUser
 * tier write: users.tier must not keep a pass tier after expiry.
 * The row is claimed by email/clerk id on sign-in instead. */
async function handlePassCheckout(db, env, session, kind) {
  const email = await buyerEmail(session, env);
  if (!email) {
    return { status: 500, body: { error: "buyer email not found — check the Checkout Session customer_details / STRIPE_SECRET_KEY" } };
  }
  const clerkUserId = clerkUserIdFromSession(session)
    || await findClerkUserIdByEmail(db, email);
  let result;
  try {
    result = await grantPass(db, {
      kind, clerkUserId, email,
      sessionId: session?.id || null,
      paymentIntent: session?.payment_intent || null,
    });
  } catch (e) {
    if (e instanceof PassesTableMissing) {
      return { status: 500, body: { error: e.message } };
    }
    throw e;
  }
  if (!result.granted) {
    // Once-per-account intro pass bought twice. The buyer WAS
    // charged: answer 200 (a retry would refuse again) with the
    // refusal in the body + log, so the charge is refunded
    // manually from the Stripe Dashboard. Never grant twice.
    console.warn(`[stripe-webhook] ${kind} pass refused for ${email}: once per account — refund session ${session?.id} manually`);
    return {
      status: 200,
      body: {
        ok: true, pass: false, kind, refused: result.reason,
        note: "once-per-account pass already used on this account — no second pass granted; refund this charge manually in Stripe",
        stripe_session_id: session?.id || null,
      },
    };
  }
  return {
    status: 200,
    body: {
      ok: true, pass: true, duplicate: !!result.duplicate,
      ...passState(result.pass),
      stripe_session_id: session?.id || null,
      ...(clerkUserId
        ? { clerk_user_id: clerkUserId }
        : { claimed: false, note: "guest checkout — pass held by email, claimed on sign-in with that email" }),
    },
  };
}

/** Stripe customer id behind a dispute: the dispute object has
 * none, so fetch the charge when a secret is configured. */
async function disputeCustomerId(dispute, env) {
  if (typeof dispute?.customer === "string") return dispute.customer;
  const chargeId = typeof dispute?.charge === "string" ? dispute.charge : dispute?.charge?.id;
  const secret = env.STRIPE_SECRET_KEY || "";
  if (!chargeId || !secret) return null;
  try {
    const res = await fetch(`https://api.stripe.com/v1/charges/${encodeURIComponent(chargeId)}`, {
      headers: { Authorization: "Basic " + btoa(secret + ":") },
    });
    if (!res.ok) return null;
    const body = await res.json().catch(() => ({}));
    return typeof body?.customer === "string" ? body.customer : null;
  } catch {
    return null;
  }
}

export async function handleStripeEvent(event, env, db) {
  const eventId = event?.id;
  const eventType = event?.type;
  if (!eventId || !eventType) return { status: 400, body: { error: "missing event id / type" } };
  const seen = await db.prepare("SELECT event_id FROM webhook_events WHERE event_id = ?")
    .bind(eventId).first();
  if (seen) return { status: 200, body: { ok: true, duplicate: true, event_id: eventId } };

  const object = event?.data?.object || {};

  if (eventType === "checkout.session.completed"
      || eventType === "checkout.session.async_payment_succeeded") {
    const sessionId = object?.id;
    if (!sessionId) return { status: 400, body: { error: "missing checkout session id" } };
    // Delayed-payment methods complete unpaid first; $0 coupon
    // orders complete as no_payment_required. Grant only those.
    if (!["paid", "no_payment_required"].includes(object?.payment_status)) {
      return { status: 200, body: { ok: true, ignored: "unpaid_checkout", payment_status: object?.payment_status || null } };
    }
    // Paid passes (#34) branch on metadata.kind before tier
    // resolution: the kind defines the entitlement, and a pass
    // must never fall through to licence minting.
    const passKind = String(object?.metadata?.kind || "").toLowerCase();
    if (PAID_PASS_KINDS.includes(passKind)) {
      const pass = await handlePassCheckout(db, env, object, passKind);
      if (pass.status === 200) await recordEvent(db, eventId, eventType);
      return { status: pass.status, body: { ...pass.body, event_id: eventId } };
    }
    const resolved = await resolveTier(object, env);
    if (!resolved.tier) {
      console.warn(`[stripe-webhook] ${eventId}: ${resolved.error}`);
      return { status: 400, body: { error: resolved.error, price_id: resolved.priceId || null } };
    }
    if (object?.mode === "subscription") {
      const sub = await handleSubscriptionCheckout(db, env, object, resolved);
      if (sub.status === 200) await recordEvent(db, eventId, eventType);
      return { status: sub.status, body: { ...sub.body, event_id: eventId } };
    }
    if (resolved.tier === "topup") {
      // Text-fetch top-up: credits, not a licence. Credit 500 to
      // the buyer's account (by email; the Clerk id is stamped
      // when the buyer signs in — see docs/credits-ledger.md).
      // Idempotent on the session id (the ref unique index) and
      // on the event id (the webhook_events check above). A
      // missing credit_ledger table is a 500 so Stripe retries —
      // the credit must land once migration 0008 is applied.
      const topup = await creditTopup(db, env, eventId, object);
      // Record only on success: a 500 (missing table / email)
      // must stay retryable — recording it would make Stripe's
      // retry a duplicate:true and the credits would never land.
      if (topup.status === 200) await recordEvent(db, eventId, eventType);
      return { status: topup.status, body: { ...topup.body, event_id: eventId } };
    }
    const tier = resolved.tier;
    let existing = null;
    try {
      existing = await db.prepare(
        "SELECT key_prefix, tier FROM licences WHERE stripe_session_id = ?").bind(sessionId).first();
    } catch (e) {
      if (!isNoSuchColumn(e)) throw e;
      // Migration 0005 not applied: the session check is
      // unavailable (the webhook_events check above still covers
      // redelivery of the same event id).
      console.warn("[stripe-webhook] licences.stripe_session_id column missing — apply migrations/0005_stripe_purchase.sql");
    }
    if (existing) {
      await recordEvent(db, eventId, eventType);
      return { status: 200, body: { ok: true, duplicate: true, event_id: eventId, key_prefix: existing.key_prefix, tier: existing.tier } };
    }
    const email = await buyerEmail(object, env);
    if (!email) return { status: 500, body: { error: "buyer email not found — check the Checkout Session customer_details / STRIPE_SECRET_KEY" } };
    if (!env.LICENCE_ED25519_PRIVATE_KEY) {
      return { status: 500, body: { error: "LICENCE_ED25519_PRIVATE_KEY secret not configured" } };
    }
    const key = mintKey(tier, env.LICENCE_ED25519_PRIVATE_KEY);
    const now = new Date().toISOString();
    const inserted = await insertLicence(db, {
      keyPrefix: key.slice(0, 24), keyHash: await keyHash(key), tier, email,
      sessionId, customerId: object?.customer || null,
      paymentIntent: object?.payment_intent || null,
      priceId: resolved.priceId || object?.metadata?.price_id || null,
      seats: tierSeats(tier), createdAt: now,
    });
    if (!inserted.stripeColumns) {
      console.warn("[stripe-webhook] licence stored WITHOUT Stripe columns (migrations 0004/0005 not applied) — refunds cannot be linked until they are");
    }
    // Zero-paste: signed-in checkout links the key to the account
    // now; guest checkout claims by email on sign-in (the licence
    // row already carries the email).
    const clerkUserId = clerkUserIdFromSession(object);
    const linked = clerkUserId
      ? await linkUser(db, { clerkUserId, email, tier, licenceKeyHash: await keyHash(key) })
      : false;
    await recordEvent(db, eventId, eventType);
    const mail = await sendLicenceEmail(env, { email, tier, key, appUrl: env.APP_URL });
    // Email never blocks the purchase: the licence is minted and
    // stored above, and Stripe retries cannot re-send the key (only
    // its hash is stored). So a failed send is 200 + a logged
    // warning, and the buyer is re-issued a key manually
    // (docs/email-setup.md §5). Never 500 here: a retry would find
    // the existing licence row and return duplicate:true without
    // ever delivering the key.
    if (!mail.sent) {
      console.warn(`[stripe-webhook] licence ${key.slice(0, 24)} minted for ${email} (${tier}) but email NOT sent: ${mail.reason}`);
    }
    return { status: 200, body: { ok: true, event_id: eventId, tier, key_prefix: key.slice(0, 24), email_sent: mail.sent, email_id: mail.id || null, stripe_session_id: sessionId, ...(clerkUserId ? { clerk_user_id: clerkUserId, linked } : {}), ...(mail.sent ? {} : { email_error: mail.reason }) } };
  }

  if (eventType === "charge.refunded") {
    // Partial refund (goodwill/price adjustment) is not a
    // chargeback: only a full refund revokes the purchase.
    if (typeof object?.amount === "number"
        && typeof object?.amount_refunded === "number"
        && object.amount_refunded < object.amount) {
      await recordEvent(db, eventId, eventType);
      return { status: 200, body: { ok: true, event_id: eventId, revoked: 0,
        reason: "partial refund — purchase stands" } };
    }
    const paymentIntent = object?.payment_intent || null;
    if (!paymentIntent) {
      await recordEvent(db, eventId, eventType);
      return { status: 200, body: { ok: true, event_id: eventId, revoked: 0, reason: "charge has no payment_intent — nothing to revoke" } };
    }
    const result = await revokeWhere(db, "stripe_payment_intent", paymentIntent);
    // A refunded top-up debits its credits back (up to the current
    // balance — spent credits stay spent). Not a licence, so the
    // revoke above finds nothing; the reversal lives in the ledger.
    const creditRefund = await reverseTopupByPaymentIntent(db, eventId, paymentIntent);
    // A refunded pass (#34) ends immediately. The row stays as
    // 'revoked' and still counts against once-per-account kinds.
    const passRefund = await revokePassByPaymentIntent(db, paymentIntent);
    await recordEvent(db, eventId, eventType);
    return { status: 200, body: { ok: true, event_id: eventId, revoked: result.revoked, refunded_credits: creditRefund.debited, passes_revoked: passRefund.revoked, ...(result.attempted ? { key_prefixes: result.keyPrefixes } : { reason: result.reason }) } };
  }

  if (eventType === "checkout.session.async_payment_failed") {
    const sessionId = object?.id;
    if (!sessionId) {
      await recordEvent(db, eventId, eventType);
      return { status: 200, body: { ok: true, event_id: eventId, revoked: 0, reason: "session has no id — nothing to revoke" } };
    }
    const result = await revokeWhere(db, "stripe_session_id", sessionId);
    const passRevoke = await revokePassBySession(db, sessionId);
    await recordEvent(db, eventId, eventType);
    return { status: 200, body: { ok: true, event_id: eventId, revoked: result.revoked, passes_revoked: passRevoke.revoked, ...(result.attempted ? { key_prefixes: result.keyPrefixes } : { reason: result.reason }) } };
  }

  if (eventType === "customer.subscription.created"
      || eventType === "customer.subscription.updated"
      || eventType === "customer.subscription.deleted") {
    const existing = object?.id ? await findSubscription(db, object.id) : null;
    const fields = subscriptionFieldsFromStripe(object, env, {
      clerkUserId: existing ? existing.clerk_user_id : null,
      email: existing ? existing.email : null,
      // Subscription events never clear/set grace — invoice
      // events own it. Preserve what is stored.
      graceUntil: existing ? existing.grace_until : null,
    });
    if (!fields.stripeSubscriptionId || !fields.tier) {
      console.warn(`[stripe-webhook] ${eventId}: subscription event without id/tier (price ${fields.stripePriceId}) — set STRIPE_PRICE_IDS or subscription metadata.tier`);
      return { status: 400, body: { error: `cannot determine subscription tier: unmapped price_id: ${fields.stripePriceId} — set STRIPE_PRICE_IDS`, price_id: fields.stripePriceId } };
    }
    if (eventType === "customer.subscription.deleted") fields.status = "canceled";
    else if (existing && existing.status === "canceled") {
      // Out-of-order stale created/updated after deletion must
      // not resurrect a canceled subscription.
      await recordEvent(db, eventId, eventType);
      return { status: 200, body: { ok: true, event_id: eventId,
        ignored: "subscription already canceled" } };
    }
    let row;
    try {
      row = await upsertSubscription(db, fields);
    } catch (e) {
      if (e instanceof SubscriptionsTableMissing) return { status: 500, body: { error: e.message } };
      throw e;
    }
    await recordEvent(db, eventId, eventType);
    return { status: 200, body: { ok: true, event_id: eventId, subscription: true, tier: row.tier, billing_period: row.billing_period, status: row.status, stripe_subscription_id: row.stripe_subscription_id, current_period_end: row.current_period_end } };
  }

  if (eventType === "invoice.payment_succeeded") {
    let result;
    try {
      result = await applyInvoicePaid(db, env, object);
    } catch (e) {
      if (e instanceof SubscriptionsTableMissing) return { status: 500, body: { error: e.message } };
      if (/no such table/i.test(e?.message || "")) {
        return { status: 500, body: { error: "credit_ledger table missing — apply migrations/0008_credit_ledger.sql" } };
      }
      throw e;
    }
    if (result.error) {
      console.warn(`[stripe-webhook] ${eventId}: ${result.error}`);
      return { status: 400, body: { error: result.error } };
    }
    await recordEvent(db, eventId, eventType);
    if (result.ignored) {
      return { status: 200, body: { ok: true, event_id: eventId, ignored: result.ignored } };
    }
    return { status: 200, body: { ok: true, event_id: eventId, subscription: true, tier: result.row.tier, status: result.row.status, stripe_subscription_id: result.row.stripe_subscription_id, credits_granted: result.grant.amount, grant_duplicate: result.grant.duplicate } };
  }

  if (eventType === "invoice.payment_failed") {
    let result;
    try {
      result = await applyInvoiceFailed(db, object);
    } catch (e) {
      if (e instanceof SubscriptionsTableMissing) return { status: 500, body: { error: e.message } };
      throw e;
    }
    await recordEvent(db, eventId, eventType);
    if (result.ignored) {
      return { status: 200, body: { ok: true, event_id: eventId, ignored: result.ignored } };
    }
    return { status: 200, body: { ok: true, event_id: eventId, subscription: true, tier: result.row.tier, status: result.row.status, grace_until: result.row.grace_until, stripe_subscription_id: result.row.stripe_subscription_id } };
  }

  if (eventType === "charge.dispute.created") {
    // Chargeback: the money is being clawed back, so entitlement
    // ends now — revoke the licence bought with this payment
    // intent, reverse top-up credits, and cancel the customer's
    // subscriptions immediately (no period-end courtesy).
    const paymentIntent = object?.payment_intent || null;
    let revoked = 0;
    let creditRefund = { debited: 0 };
    let passRevoke = { revoked: 0 };
    if (paymentIntent) {
      const result = await revokeWhere(db, "stripe_payment_intent", paymentIntent);
      revoked = result.revoked;
      creditRefund = await reverseTopupByPaymentIntent(db, eventId, paymentIntent);
      passRevoke = await revokePassByPaymentIntent(db, paymentIntent);
    }
    const customerId = await disputeCustomerId(object, env);
    const subscriptionsCanceled = await cancelSubscriptionsForCustomer(db, customerId);
    await recordEvent(db, eventId, eventType);
    return { status: 200, body: { ok: true, event_id: eventId, dispute: true, revoked, refunded_credits: creditRefund.debited, passes_revoked: passRevoke.revoked, subscriptions_canceled: subscriptionsCanceled, ...(customerId ? {} : { note: "no Stripe customer resolved for dispute — subscription rows untouched (needs STRIPE_SECRET_KEY to fetch the charge)" }) } };
  }

  await recordEvent(db, eventId, eventType);
  return { status: 200, body: { ok: true, ignored: eventType, event_id: eventId } };
}

// A shared Stripe account can send one product's event to every endpoint.
function hasForeignProduct(object) {
  const tags = [
    object?.metadata?.product,
    object?.subscription_details?.metadata?.product,
    object?.parent?.subscription_details?.metadata?.product,
  ];
  if (Array.isArray(object?.lines?.data)) {
    for (const line of object.lines.data) tags.push(line?.metadata?.product);
  }
  return tags.some(tag => typeof tag === "string" && tag.trim() !== "" &&
    tag.trim().toLowerCase() !== "archivecheck");
}
function sandboxCheckoutOwnership(event, env) {
  if (event.livemode !== false
      || (event.type !== "checkout.session.completed"
          && event.type !== "checkout.session.async_payment_succeeded") ||
      env.STRIPE_SANDBOX_CHECKOUT_ISOLATION !== "on") return "not_required";
  const ids = String(env.STRIPE_SANDBOX_PAYMENT_LINK_IDS || "").split(",").map(id => id.trim());
  const allowed = new Set(ids);
  if (allowed.size !== ids.length || ids.some(id => !/^plink_[A-Za-z0-9]+$/.test(id))) {
    return "not_configured";
  }
  return allowed.has(event.data?.object?.payment_link) ? "owned" : "unproven";
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== "POST") return json({ error: "POST only" }, 405);
  let rawBody = "";
  try {
    rawBody = await request.text();
  } catch {
    return json({ error: "could not read request body" }, 400);
  }
  if (!env.STRIPE_WEBHOOK_SECRET && !env.STRIPE_WEBHOOK_SECRET_SANDBOX) {
    return json({ error: "STRIPE_WEBHOOK_SECRET not configured — set the signing secret for this endpoint's mode" }, 503);
  }
  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return json({ error: "invalid JSON" }, 400);
  }
  // Mode selects the secret; trusted only after raw-body verification.
  // A sandbox signature can never authenticate a live event or vice versa.
  if (typeof event?.livemode !== "boolean") return json({ error: "missing Stripe event mode" }, 400);
  const secret = event.livemode ? env.STRIPE_WEBHOOK_SECRET : env.STRIPE_WEBHOOK_SECRET_SANDBOX;
  if (!secret || !verifyStripeSignature(rawBody, request.headers.get("Stripe-Signature"), [secret]).ok) {
    return json({ error: "invalid signature for Stripe event mode" }, 400);
  }
  if (hasForeignProduct(event.data?.object)) return json({ ok: true, ignored: "different_product" });
  const ownership = sandboxCheckoutOwnership(event, env);
  if (ownership === "not_configured") return json({ error: "Sandbox Checkout ownership not configured" }, 503);
  if (ownership === "unproven") return json({ ok: true, ignored: "unproven_checkout" });
  if (!env.DB) return json({ error: "D1 binding DB not configured" }, 500);
  try {
    const result = await handleStripeEvent(event, env, env.DB);
    // Operator alerting (never blocks, never throws): 5xx, failed
    // licence email, refused pass. Stub until RESEND_API_KEY lands.
    await alertWebhookProblem(env, {
      provider: "Stripe", eventId: event?.id, eventType: event?.type,
      status: result.status, body: result.body });
    return json(result.body, result.status);
  } catch (err) {
    await alertWebhookProblem(env, {
      provider: "Stripe", eventId: event?.id, eventType: event?.type,
      status: 500, body: { error: String(err?.message || err) } });
    return json({ error: `webhook failed: ${err?.message || err}` }, 500);
  }
}
