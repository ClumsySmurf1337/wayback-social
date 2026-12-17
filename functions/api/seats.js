// /api/seats — Studio seat invites (audit 2026-12-15 §2.3).
//   GET    own pool (owner) + own membership (invitee), claiming
//          a pending invite for this account on read.
//   POST   {email} invite — Studio owners only (subscription or
//          linked licence; passes/admin do not create pools).
//   DELETE {email} revoke — frees the seat immediately.
// Invite email is best-effort via Resend when configured; the
// invite works by email match on sign-in either way, and the
// response says honestly whether mail was sent.
import { verifyClerkSession, bearerToken } from "../_lib/clerk-session.js";
import { SUSPENDED_ERROR, isUserSuspended } from "../_lib/suspension.js";
import { checkRateLimit } from "../_lib/rate-limit.js";
import {
  SEATS_INCLUDED, inviteSeat, listOwnerSeats, normalizeEmail,
  ownerEntitlement, revokeSeat, seatMembership,
} from "../_lib/seats.js";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json" } });
}

async function sendInviteEmail(env, { email, ownerEmail }) {
  if (!env.RESEND_API_KEY) return { sent: false, reason: "email not configured" };
  const from = env.RESEND_FROM || "ArchiveCheck <onboarding@resend.dev>";
  const appUrl = (env.APP_URL || "https://archivecheck.northforgelabs.dev").replace("app.deletedproof.northforgelabs.dev","deletedproof.northforgelabs.dev").replace(/\/$/, "");
  const text = [
    `${ownerEmail || "A Studio plan owner"} invited you to a seat on their ArchiveCheck Studio plan.`,
    ``,
    `Sign in (or sign up) with this email address — ${email} — and Studio limits apply to your account automatically. No key to paste.`,
    ``,
    `${appUrl}/dashboard.html`,
    ``,
    `Public archived posts only. Found ≠ guilty. Not found ≠ not real.`,
  ].join("\n");
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [email],
        subject: "Your ArchiveCheck Studio seat", text }),
    });
    return res.ok ? { sent: true } : { sent: false, reason: `Resend ${res.status}` };
  } catch (e) {
    return { sent: false, reason: "email send failed" };
  }
}

async function poolState(env, session) {
  const owner = await ownerEntitlement(env.DB, {
    clerkUserId: session.userId, email: session.email });
  const seats = owner.studio ? await listOwnerSeats(env.DB, session.userId) : [];
  const member = await seatMembership(env.DB, {
    clerkUserId: session.userId, email: session.email }, { claim: true });
  return {
    ok: true,
    owner: owner.studio ? {
      tier: "studio", source: owner.source,
      used: seats.length + 1, included: SEATS_INCLUDED,
      seats: seats.map((s) => ({ email: s.invitee_email, status: s.status,
        invited_at: s.created_at, claimed_at: s.claimed_at || null })),
    } : null,
    member: member ? { tier: "studio", status: member.status,
      owner_email: member.owner_email } : null,
  };
}

export async function onRequest(context) {
  const { request, env } = context;
  const limited = await checkRateLimit(env, request,
    { tier: "free", source: "anonymous" }, undefined, "auth");
  if (limited) return json({ error: limited.body.error }, 429);
  try {
    if (!env || !env.DB) return json({ error: "seat storage unavailable — try again later" }, 503);
    const token = bearerToken(request);
    if (!token) return json({ error: "sign in first — seats live on your account" }, 401);
    const session = await verifyClerkSession(env, token);
    if (await isUserSuspended(env.DB, {
      clerkUserId: session.userId, email: session.email })) {
      return json({ ok: false, error: SUSPENDED_ERROR }, 403);
    }
    if (request.method === "GET") return json(await poolState(env, session));
    if (request.method === "POST" || request.method === "DELETE") {
      let body = {};
      try { body = await request.json(); } catch (e) { /* handled below */ }
      const email = normalizeEmail(body && body.email);
      if (!email) return json({ error: "Enter a valid email address." }, 400);
      const owner = await ownerEntitlement(env.DB, {
        clerkUserId: session.userId, email: session.email });
      if (!owner.studio) {
        return json({ ok: false, error: "Seats come with Studio — your account does not hold a Studio plan (subscription or pack) right now. See Pricing." }, 403);
      }
      if (request.method === "DELETE") {
        const res = await revokeSeat(env.DB, session.userId, email);
        return json({ ...res, ...(await poolState(env, session)) },
          res.ok ? 200 : (res.status || 400));
      }
      const res = await inviteSeat(env.DB,
        { clerkUserId: session.userId, email: session.email }, email);
      if (!res.ok) return json(res, res.status || 400);
      const mail = res.duplicate ? { sent: false, reason: "already invited" }
        : await sendInviteEmail(env, { email, ownerEmail: session.email });
      return json({ ...res, email_sent: mail.sent,
        ...(mail.sent ? {} : { email_note: "Invite saved — email not sent (" +
          mail.reason + "). Ask them to sign in with " + email +
          " and Studio applies automatically." }),
        ...(await poolState(env, session)) });
    }
    return json({ error: "method not allowed" }, 405);
  } catch (e) {
    if (e && e.status) return json({ error: e.message }, e.status);
    return json({ error: "seats failed: " + (e && e.message ? e.message : String(e)) }, 500);
  }
}
