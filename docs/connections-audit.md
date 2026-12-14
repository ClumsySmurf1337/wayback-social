# ArchiveCheck connections audit

Date: 2026-12-13. Scope: code, `wrangler.toml`, `web/config.js`, and
project docs in this repo, plus the parent agent's live-state notes
through 2026-12-12 evening. No secret values are recorded here — env
var **names** only. "Set / unset" below is as last verified live
(2026-12-11/12); re-verify names (never values) in Cloudflare Pages →
`deletedproof` → Settings → Variables and Secrets before acting.

Hosts: production `deletedproof.northforgelabs.dev` (+ `app.` /
`verify.` / `osint.` / `legal.` variants), preview/QA
`develop.deletedproof.pages.dev`. Deploy flow: `develop` → preview
only, `main` → production.

## Summary

| Connection | State | Blocking John step |
|---|---|---|
| Clerk | Prod + dev instances live; webhooks created, secrets not pasted | Paste 2 webhook signing secrets; finish prod sign-up test |
| Stripe | Live + sandbox catalogs/links/webhooks; secret key unset | Paste `STRIPE_SECRET_KEY`; $0.50 live test + refund |
| Resend | Code wired, sender set, API key unset, domain unverified | Create account/key, verify domain, paste key |
| R2 | Buckets + binding exist; S3 secrets unset → packs 503 | Create R2 API token, paste 3 secrets |
| D1 | Bound, migrations 0001–0010 live; 0011/0012 lazy in code | None required (canonical apply optional) |
| Turnstile | Widget fixed, deliberately OFF via kill-switch | Decide re-enable; regenerate secret first |
| MemGator | Self-hosted, CLI-only; health timer fragile on VM restart | None unless tunnel token rotation wanted |

## Clerk

- App `ArchiveCheck` (renamed from Socialz). Production instance on
  `deletedproof.northforgelabs.dev`, Frontend API
  `clerk.northforgelabs.dev`; development instance serves preview/QA.
  DNS records verified, SSL issued, email-code sign-up/sign-in on,
  password kept, Google SSO **disabled** (John's call, no OAuth for
  now), Protect Device Intelligence + suspicious-sign-up challenge
  disabled after they blocked sign-ups, allowed subdomains list
  populated (apex + app/verify/osint/legal).
- Frontend: `web/auth-ui.js`, per-host sign-in titles
  (ArchiveCheck/DeletedProof/HandleHistory/PostTrace/PastProof),
  publishable key served by `/api/config` from
  `CLERK_PUBLISHABLE_KEY` (pk_test preview / pk_live production);
  `web/config.js` carries a pk_test fallback only.
- Backend env names: `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`
  (re-pasted by John 2026-12-11 after the secret-wipe incident),
  `CLERK_WEBHOOK_SECRET`, `CLERK_WEBHOOK_SECRET_SANDBOX`.
- Webhook endpoint `POST /api/clerk-webhook`
  (`functions/api/clerk-webhook.js`, docs/clerk-webhook.md): manual
  Svix verification, fail-closed **503 without the secret**,
  user.created/updated/deleted sync to D1 `users`, dedupe +
  out-of-order guard, migration 0012 lazy-ensured.
- Dashboard endpoints **created 2026-12-12** for both instances
  (prod → apex `/api/clerk-webhook`, dev → preview
  `/api/clerk-webhook`, subscribed to user.created/updated/deleted).
  Signing secrets exist in the dashboard, masked, not yet copied.

John steps:
1. Clerk Dashboard → Production → Webhooks → endpoint → reveal
   Signing Secret → paste into Pages **Production** env as
   `CLERK_WEBHOOK_SECRET`. Repeat Development →
   `CLERK_WEBHOOK_SECRET_SANDBOX` in **Preview** env. Use the safe
   env-write route — never PATCH `deployment_configs` without every
   secret value (2026-12-11 wipe rule).
2. Send a test `user.created` from each endpoint; confirm 200 in
   Message Attempts and a row in D1 `users`.
3. Finish the prod sign-up test (secure password card; test-mode
   `+clerk_test` email + code) → dashboard signed-in check, then
   close GitHub issue #6.
4. Optional decisions: session inactivity timeout (24h suggested),
   sign-up restrictions, secondary email provider. Clerk CLI still
   needs John's one-time `clerk auth login` if CLI use is wanted.

## Stripe

- Two accounts: sandbox (preview/test links) and live
  "NORTHFORGE LABS LLC" (production links). `web/config.js`
  `CHECKOUT` host-selects test vs live Payment Links: one-time
  Starter/Pro/Studio/Bundle/top-up, monthly + annual subscriptions,
  Sample/Taster/Week Pro passes — all links exist both modes.
- Webhooks v4 in both modes (sandbox → preview, live → apex),
  events: checkout completed/async failed, refund, dispute,
  subscription created/updated/deleted, invoice succeeded/failed.
  Earlier webhook versions disabled. Billing portal configured
  both modes.
- Env names: `STRIPE_WEBHOOK_SECRET`,
  `STRIPE_WEBHOOK_SECRET_SANDBOX`, `STRIPE_PRICE_IDS` (JSON
  price→tier map, both envs), `STRIPE_SECRET_KEY`,
  `STRIPE_PORTAL_CONFIGURATION`, `STRIPE_PORTAL_LIVE_OK`,
  `APP_URL`.
- Sandbox purchases verified end-to-end in D1 2026-12-11 (Starter,
  top-up credits, Pro subscription, Taster pass).
- Known defects: sandbox `STRIPE_PRICE_IDS` has a Studio-monthly
  price-id typo (exact fix in docs/stripe-webhook.md); Pro
  subscription checkout description says "one-time" (Stripe product
  copy, site copy is correct).
- `STRIPE_SECRET_KEY` is **unset** in both envs: checkout/webhook
  happy path works on metadata, but billing-portal sessions and
  webhook fallback lookups need it. Stripe's API cannot mint API
  keys — John must copy it from the dashboard.
- Tax: no `tax_code`, `automatic_tax` off, deliberately unchanged;
  sales-tax decision is issue #28 and gates live volume.

John steps:
1. Stripe Dashboard (live) → Developers → API keys → copy secret
   key → Pages Production `STRIPE_SECRET_KEY`; repeat sandbox key
   → Preview. Same safe env-write route as Clerk.
2. Fix the sandbox `STRIPE_PRICE_IDS` typo and the Pro product
   description (dashboard copy edit).
3. Live $0.50 Sample purchase with John's card, then refund;
   verify D1 pass row, webhook delivery, refund revocation.
   Report the charge. ($1/$5 checks only if John confirms; $15
   top-up needs fresh say-so.)
4. Decide sales tax (#28) before promoting live volume.

## Resend (email)

- Code wired: licence/top-up/alert email via
  `https://api.resend.com/emails` (docs/email-setup.md). Email
  failure never blocks a purchase; without a key it no-ops/logs.
- Env names: `RESEND_API_KEY` (**unset**), `RESEND_FROM` (set both
  envs; licence sender on the deletedproof subdomain),
  `ALERT_EMAIL` (optional, defaults to the sales address).
- Contact/order address `sales@deletedproof.northforgelabs.dev` is
  wired in `web/config.js` + `web/trust.html`; John's Gmail is
  never public. A tentative switch to `sales@northforgelabs.dev`
  was floated, not locked. Inbound plan: Cloudflare Email Routing
  forwarding sales@ to John's Gmail — not set up yet.
- Nothing sends from the domain until Resend domain verification
  completes. Free tier is sufficient at current volume; standing
  rule is free sources/tiers until paying customers.

John steps:
1. Create Resend account; create a **Sending-access** API key.
2. Add/verify the sending domain in Resend; give Hops the exact
   DNS values Resend shows (SPF/DKIM/DMARC) to add via the
   Cloudflare API — values come from the dashboard, never a guide.
3. Paste the key as Pages `RESEND_API_KEY` (both envs or prod
   first). Then send a test licence/top-up email and confirm
   delivery.
4. Decide the contact-address switch; approve Email Routing setup
   for inbound sales@.

## R2 (evidence packs)

- Buckets exist: `deletedproof-packs` (prod) and
  `deletedproof-packs-staging` (preview). `wrangler.toml` binds
  `PACKS` → `deletedproof-packs`.
- Upload/download use S3-compatible presigned URLs
  (`functions/api/packs-upload.js`, `packs-download.js`), not the
  binding. Env names: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
  `R2_SECRET_ACCESS_KEY` — **all unset**, so pack endpoints answer
  503 in prod (honest failure, issue #5). `PACKS_BUCKET` optional
  (defaults to `deletedproof-packs`).
- Quotas/limits are enforced in code + D1 (migration 0011
  lazy-created); lifecycle intent: free packs 30 days, paid 365
  days (docs/storage-auth-plan.md).

John steps:
1. Cloudflare Dashboard → R2 → Manage API Tokens → create token
   scoped to the two packs buckets (Object Read & Write).
2. Paste `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
   `R2_SECRET_ACCESS_KEY` into Pages env (prod bucket values for
   Production; staging bucket for Preview, with `PACKS_BUCKET`
   set per env if they differ).
3. Confirm lifecycle rules on both buckets; then run a pack
   upload → list → download round-trip on staging, then prod.

## D1

- Database `wayback-social-licences`, binding `DB` in
  `wrangler.toml`, same database both envs. Holds licences, users,
  subscriptions, passes, credit ledger, suspension, rate limits,
  evidence/pack usage, webhook events.
- Migrations in repo: 0001–0012. Live-applied: 0001–0010
  (verified 2026-12-11). 0011 (pack uploads) and 0012 (Clerk
  webhook) are lazy-created by code; canonical apply is still
  pending but not blocking.
- Env names: none (binding only). Related secrets that touch D1
  flows: `LICENCE_ED25519_PRIVATE_KEY` /
  `LICENCE_ED25519_PUBLIC_KEY` (DP2 mint/verify; keypair rotated
  2026-12-11, public key in env), `LICENCE_SECRET` (DP1, unset —
  demo keys unlock nothing in prod), `ADMIN_SECRET` (suspension
  admin endpoint; rotated, stored locally chmod 600, never in
  repo).

John steps: none required. Optional: approve canonical apply of
0011/0012 for cleanliness; decide when to shred the local licence
keygen file after mint proof.

## Turnstile (bot check)

- Widget exists (invisible); its domain list was fixed 2026-12-11
  to apex + app/verify/osint/legal + pages.dev (missing subdomains
  were the root cause of free-search failures since 2026-11-27).
- Bot check is deliberately **OFF** (John approved 2026-12-11):
  `TURNSTILE_DISABLED=1` in both Pages envs, code skips
  verification, `/api/config` serves no site key,
  `web/config.js` `TURNSTILE.enabled: false`. Search currently
  relies on WAF rate limiting + D1 hourly limits.
- Env names: `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`
  (secret value was wiped in the 2026-12-11 incident and not
  re-pasted; pairing unproven), `TURNSTILE_DISABLED`.
- The site key in `web/config.js` is public by design; the secret
  key must never appear in code, docs, or chat.

John steps:
1. Decide: re-enable now or keep off until traffic/marketing.
2. If re-enabling: Cloudflare Dashboard → Turnstile → widget →
   regenerate secret → paste `TURNSTILE_SECRET_KEY` (both envs),
   remove `TURNSTILE_DISABLED`, set `enabled: true` in
   `web/config.js`, deploy, then live-test free search on apex +
   one subdomain before calling it done.

## MemGator

- Self-hosted MemGator 1.0-rc9 (patched for egress proxy) on the
  VM at `127.0.0.1:1208`, public via Cloudflare Tunnel at
  `memgator.northforgelabs.dev` (docs/memgator-deploy.md).
  **CLI/internal only** — the public web search does not use it,
  and sources are never named in the public UI.
- Env name: `MEMGATOR_URL` (CLI; unset defaults to the public
  URL, `off` disables). Tunnel token lives in
  `ops/memgator/tunnel-token` (0600, gitignored) — never in repo
  or chat. Binaries/logs/PIDs under `ops/memgator/` must be
  excluded from any push.
- Health: 15-minute healthcheck restarts only failed components
  (issue #31). Fragility: VM/runtime restarts wipe `/etc`, so
  systemd units vanish until `ops/memgator/install-systemd.sh`
  is re-run with sudo from a session holding fresh egress proxy
  credentials; judge health by the public URL + cloudflared log
  after ~30s, not a direct edge curl.

John steps: none for normal operation. Only if wanted: approve
tunnel-token rotation (delete/recreate tunnel, new token file) —
it was once exposed in a process list; rotation has not been
done and needs John's explicit call.

## Other env names seen in code (for completeness)

- `PADDLE_WEBHOOK_SECRET`, `PADDLE_WEBHOOK_SECRET_SANDBOX`,
  `PADDLE_API_KEY`, `PADDLE_PRICE_IDS` — Paddle is placeholder/
  parked (issues #3/#4, John keep/drop decision); Stripe is the
  live checkout.
- `CDX_FETCH_TIMEOUT_MS`, `CDX_RETRY_BASE_MS` — optional tuning
  for the CDX proxy; defaults in code.
- `WAYBACK_SOCIAL_LICENCE_SECRET` — CLI DP1 demo secret, local
  only.
- YouTube API key: parked, not in env, never paste (issue #8).

## Consolidated John checklist (in order)

1. Paste Clerk webhook signing secrets (prod + dev) → test events.
2. Finish prod sign-up password card → close #6.
3. Paste Stripe secret keys (live + sandbox); fix price-id typo +
   Pro copy; run $0.50 live Sample + refund.
4. Resend: account, sending key, domain DNS values, paste key.
5. R2: create scoped API token, paste 3 secrets, confirm
   lifecycle rules.
6. Decide Turnstile re-enable (regenerate secret if yes).
7. Decisions: sales tax (#28), contact email switch, Paddle
   keep/drop (#3/#4), domain (#2), rename (#1), MemGator token
   rotation, clumsysmurf34 Cloudflare invite acceptance (#30).
8. Search Console + Bing verification clicks (#10) before
   marketing posts.

Standing safety rules for every paste above: secrets go only into
Cloudflare Pages env (or the provider dashboard), never chat/repo;
never PATCH Pages `deployment_configs` without every secret value
in hand; suppress stderr in secret-handling scripts; report every
live charge.
