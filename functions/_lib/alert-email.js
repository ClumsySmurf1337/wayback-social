// Operator alert email — webhook failure alerting stub (gap audit
// §8: "no error alerting on webhook failures — a failed mint is
// silent"). Sends via Resend when RESEND_API_KEY is set; until
// John pastes that key this is a structured console.warn + a
// {sent:false} return, so wiring it in now costs nothing and the
// alerts start flowing the day the key lands — no code change.
//
// Env: RESEND_API_KEY, RESEND_FROM, ALERT_EMAIL (recipient;
// defaults to the public sales address, which Email Routing
// forwards to John — never a personal inbox in code).
// NEVER throws and never blocks the caller: alerting must not turn
// a handled webhook error into a second failure. No searched
// handles/results, no raw keys — event ids, tiers, error text only.
import { SANDBOX_FROM } from "./licence-email.js";

export const DEFAULT_ALERT_EMAIL = "sales@deletedproof.northforgelabs.dev";

export async function sendAlertEmail(env, { subject, text }) {
  const to = (env && env.ALERT_EMAIL) || DEFAULT_ALERT_EMAIL;
  const line = `[alert] ${subject} — ${String(text || "").slice(0, 300)}`;
  if (!env || !env.RESEND_API_KEY) {
    console.warn(line + " (alert email skipped: RESEND_API_KEY not configured)");
    return { sent: false, reason: "RESEND_API_KEY not configured", to };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.RESEND_FROM || SANDBOX_FROM,
        to: [to],
        subject: `[ArchiveCheck] ${subject}`,
        text: String(text || ""),
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.warn(line + ` (alert email failed: Resend ${res.status})`);
      return { sent: false, reason: `Resend ${res.status}: ${detail.slice(0, 200)}`, to };
    }
    const body = await res.json().catch(() => ({}));
    return { sent: true, reason: "sent", id: body?.id || null, to };
  } catch (e) {
    console.warn(line + ` (alert email threw: ${e?.message || e})`);
    return { sent: false, reason: String(e?.message || e), to };
  }
}

/** Alert on a webhook outcome that needs a human: a 5xx (Stripe
 * will retry, but a persistent one means buyers get nothing), a
 * licence minted whose key email failed (manual re-issue), or a
 * refused once-per-account pass (manual refund). Returns the
 * sendAlertEmail result, or null when no alert was warranted. */
export async function alertWebhookProblem(env, { provider, eventId, eventType, status, body }) {
  const b = body || {};
  let subject = null;
  if (status >= 500) subject = `${provider} webhook ${status} on ${eventType || "event"}`;
  else if (b.email_sent === false && b.tier) subject = `${provider} licence email failed (${b.tier}) — manual re-issue needed`;
  else if (b.refused === "once_per_account") subject = `${provider} pass refused (once per account) — manual refund needed`;
  if (!subject) return null;
  const text = [
    subject,
    ``,
    `Event: ${eventId || "(none)"} (${eventType || "unknown type"})`,
    `Response status: ${status}`,
    `Detail: ${b.error || b.email_error || b.note || "(none)"}`,
    b.stripe_session_id ? `Checkout session: ${b.stripe_session_id}` : null,
    ``,
    `Stripe retries 5xx automatically; if this repeats, check the`,
    `Pages Function logs and docs/email-setup.md §5 (re-issue).`,
  ].filter((l) => l !== null).join("\n");
  return sendAlertEmail(env, { subject, text });
}
