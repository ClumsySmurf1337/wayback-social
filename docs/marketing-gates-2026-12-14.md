# Marketing gates — 2026-12-14

- Sample report live at `/sample` (dated, labelled not-live, one
  verified capture, nothing invented).
- Turnstile: widget domains cover apex + app/verify/osint/legal +
  pages.dev + develop preview. Secret rotated via API and set in
  Pages Production + Preview (merge PATCH, other secrets intact);
  `TURNSTILE_DISABLED` removed; `web/config.js` enabled:true.
  Kill-switch if search breaks: set `TURNSTILE_DISABLED=1` both
  envs + enabled:false, redeploy. Browser free-search check on all
  5 hosts still required (curl cannot solve Turnstile; tokenless
  API calls should now 403).
- Resend: DNS records present in Cloudflare (DKIM TXT, rsend +
  send CNAMEs) but domain is NOT verified — test send refused
  403 "domain is not verified". Sending-access key cannot list
  domains or trigger verify (401). Needs dashboard Verify click
  (or full-access key), then admin `resend_check` test send.
  Admin action: POST /api/admin {action:"resend_check",
  verify:true, test_email:true} with x-admin-secret; test mail
  goes only to johnhamilton@muse.ai.
- Broad benchmark @jack (one run): 9/14 found, 4m00s. Fixes
  shipped: Arquivo fallback mode=cdx (was 400), locked count
  capped at limit (was double-counting), primary early-exit at
  cap. Common Crawl proxy returned 521/504 HTML — rescue source
  currently useless; re-benchmark after fixes.
