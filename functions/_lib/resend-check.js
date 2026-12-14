// Resend domain check + test send (admin-only surface).
// Uses env RESEND_API_KEY server-side; the key never leaves the
// Function and is never returned. Sending-access keys may not be
// allowed to read domains — that failure is reported honestly and
// the test send (the real proof) still runs when requested.
const API = "https://api.resend.com";
export const TEST_RECIPIENT = "johnhamilton@muse.ai";
export const EXPECTED_DOMAIN = "deletedproof.northforgelabs.dev";

async function call(env, path, init = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  let body = null;
  try { body = await res.json(); } catch { /* non-JSON */ }
  return { status: res.status, ok: res.ok, body };
}

export async function resendCheck(env, { verify = false, testEmail = false } = {}) {
  if (!env || !env.RESEND_API_KEY) {
    return { ok: false, error: "RESEND_API_KEY not configured" };
  }
  const out = { ok: true, domain: null, verify_triggered: false, test_email: null };
  const list = await call(env, "/domains");
  if (list.ok && Array.isArray(list.body?.data)) {
    const d = list.body.data.find((x) => x.name === EXPECTED_DOMAIN);
    if (d) {
      out.domain = { name: d.name, status: d.status, region: d.region ?? null };
      if (verify && d.status !== "verified") {
        const v = await call(env, `/domains/${d.id}/verify`, { method: "POST" });
        out.verify_triggered = v.ok;
        out.verify_status = v.status;
      }
    } else {
      out.domain = { name: EXPECTED_DOMAIN, status: "not_found" };
    }
  } else {
    out.domain = {
      name: EXPECTED_DOMAIN, status: "unknown",
      detail: `domain list HTTP ${list.status} (sending-access key may not read domains)`,
    };
  }
  if (testEmail) {
    // Only send when the domain is verified, or when status is
    // unknown (key cannot read domains) — Resend itself will
    // refuse an unverified sender, which is also proof either way.
    if (out.domain.status === "verified" || out.domain.status === "unknown") {
      const send = await call(env, "/emails", {
        method: "POST",
        body: JSON.stringify({
          from: env.RESEND_FROM ||
            "ArchiveCheck <licences@deletedproof.northforgelabs.dev>",
          to: [TEST_RECIPIENT],
          subject: "ArchiveCheck email check",
          text: "ArchiveCheck transactional email is working. " +
            "This is an admin-triggered test message.",
        }),
      });
      out.test_email = {
        sent: send.ok, http_status: send.status,
        id: send.ok ? (send.body?.id ?? null) : null,
        error: send.ok ? null
          : (send.body?.message || send.body?.name || "send refused"),
        to: TEST_RECIPIENT,
      };
    } else {
      out.test_email = { sent: false, skipped: `domain status ${out.domain.status}` };
    }
  }
  return out;
}
