# Production-readiness gap audit — wayback-social / ArchiveCheck

Audited 2026-12-11 against the local tree (post-merge batch built locally,
push to `develop` in flight; bot check disabled via `TURNSTILE_DISABLED=1`,
widget domains fixed). Read-only audit; file-level evidence inline.

**Headline:** the product surface is broad and mostly built, but the
money path is not closed: a live buyer today pays and gets nothing
automatically (no webhook endpoint, no licence private key in Pages, no
Resend, migrations unapplied). Caps are enforced **client-side only** —
every proxy will serve a free/anonymous caller far beyond tier caps, and
`/api/cdx` doesn't even clamp `limit`. There is **no rate limiting and
no suspension mechanism anywhere**, which matters more now that the bot
check is off. Subscriptions (the decided main model) are designed but
not built: no recurring prices, no subscription webhook events, billing
portal refuses live keys by design. Clerk is dev-instance only.

Effort key: S = hours, M = a day-ish, L = multi-day / multi-round.

---

## 1. Feature completeness vs pricing.yaml tiers

Caps (pricing.yaml): Free 25/3/3, Starter 250/7/10, Pro 2,500/14/50,
Studio/Bundle 25,000/14/200 (archive_limit / find_networks /
batch_targets); fetch_text 5/100/1,000/10,000; evidence_reports
0/0/0/10; seats 1/1/1/5.

| Cap/feature | Web | Server (Functions) | CLI |
|---|---|---|---|
| archive_limit | Enforced in UI: `web/console.js:223` clamps limit to caps; badge/limit label `console.js:141-145` | **Not enforced.** Proxies take caller-supplied `limit`: arquivo/ghostarchive/commoncrawl clamp to `MAX_LIMIT=1000` (`functions/api/arquivo.js:52`, `ghostarchive.js:55`, `commoncrawl.js`); **`/api/cdx` forwards `limit` unclamped** (`functions/api/cdx.js:32` allowlist, no parseLimit) — anonymous caller can request 100k captures | Enforced via `wayback_social/plans.py` |
| find_networks | UI gate (console/presets) | N/A (client fans out per network) — but each fan-out call is an unmetered proxy hit | Enforced |
| batch_targets | UI gate (`web/batch.js`) | No server batch endpoint; Wayback-only client loop | Enforced |
| deleted_diff | Gate dialog works (verified live 2026-11-27) | `/api/live-check` itself is ungated — anyone can call it directly | Gated (Track R B1 fix) |
| keyword_search (Pro+) | UI gate `console.js:243` | `/api/arquivo?mode=keyword` ungated server-side | Enforced |
| exports csv/json/jsonl/html | UI-gated buttons (`console.js:147`) | N/A (client-side generation) | Enforced |
| fetch_text | **No web spend point** — cap exists in `web/licence.js:56-61` only | Credits spend endpoint exists (`functions/api/credits/spend.js`, key-authenticated, idempotent) but nothing on the web calls it | `--fetch-credits` built; included-cap logic in `functions/_lib/credits.js` |
| evidence_reports (Studio 10) | Dashboard display + local fallback (`web/dashboard-server.js`, `web/evidence-usage.js`) | `functions/api/evidence-usage.js` counts against D1 (migration 0003, unapplied); licence-not-active → 403 | Local-first counting |
| seats (Studio 5) | **Sold, not built.** `seats` stored on licence row (`stripe-webhook.js:126`, `licence-check.js:58,66,75`) but no invite/seat enforcement anywhere | — | — |
| commercial_use / support tier | Copy only | — | — |
| cloud-saved packs (sub perk) | `functions/api/packs-upload.js` exists (R2 presigned PUT, DP2-verified) but R2 secrets unset → 503 | Blocked on secrets | — |

**Verdict:** tier model is coherent and synced (pricing.yaml →
plans.py + config.js), but enforcement is honour-system on the web.
Anyone with curl gets Pro-level archive volume free; paying tiers buy
UI convenience + evidence reports + credits, not enforced capacity.
That is a launch-quality and abuse problem, and it undercuts the
upsell. Server-side tier resolution (licence key or Clerk session →
tier → clamp) on the four proxies + live-check is the fix.

## 2. Rate limiting / abuse

- **None exists.** No per-IP, per-user, or per-licence limiting in any
  Function; no `cf-connecting-ip` handling anywhere (grep: zero hits).
  `functions/api/cdx.js:13-16` comment openly relies on the page's
  free-tier cap + the shared 100k req/day Functions budget.
- Bot check is currently **off** (`TURNSTILE_DISABLED=1`, both envs),
  so the proxies are fully open. One script can burn the entire
  100k/day Functions free budget (site down for everyone until UTC
  midnight) and get the shared egress IP rate-limited/banned by
  archive.org / Arquivo.pt / Ghostarchive / Common Crawl (arquivo.js:35
  already notes the shared-IP 429 risk).
- Edge cache (5 min on CDX responses) helps repeat identical queries only.
- Cloudflare free-tier ceilings to design against: Pages Functions
  100k req/day; D1 5M reads / 100k writes per day; KV writes 1k/day
  (too tight for per-request counters); R2 10 GB-month, zero egress.
  Practical free options: (a) Cloudflare WAF rate-limiting rule
  (free plan: 1 rule) on `/api/*` per IP; (b) D1 counter table with
  coarse buckets (per-IP per-hour) — writes bounded by bucket count;
  (c) re-enable Turnstile once secret pairing is proven (domains now
  fixed). Do (a) immediately, (b) with server-side caps, (c) after proof.
- Also missing: request timeouts/size caps are present on
  arquivo/ghostarchive/commoncrawl (FETCH_TIMEOUT_MS) — good; `/api/cdx`
  has no explicit timeout.

## 3. Account suspension / banning

- **No suspension mechanism.** Licence `status` is `active | revoked |
  refunded` (migrations/0001_licences.sql:22) and revocation is only
  driven by refund/async-failure webhooks
  (`stripe-webhook.js:144-162`, `paddle-webhook.js:161`).
  `evidence-usage.js:31` already 403s non-active licences — the check
  pattern exists, the admin action doesn't.
- No user-level flag (users table, migration 0002, has no status
  column), no IP blocklist, no admin route, no audit log of admin actions.
- Needed: migration adding `users.status` (`active|suspended`) +
  `licences.status='suspended'`; checks in the shared verify path
  (`functions/_lib/verify-key.js` consumers: licence-check,
  link-licence, evidence-usage, packs-upload, credits spend) and in
  Clerk-session resolution; an admin endpoint (shared-secret header,
  not Clerk) to suspend/unsuspend by email/clerk_user_id/key_prefix;
  suspension also cancels/pauses Stripe subscription (once subs exist)
  or at minimum blocks portal access. Clerk itself can ban users
  (Backend API) — wire both so sign-in dies too.

## 4. Payments

Code-complete locally:
- One-time checkout: 5 live Payment Links verified working
  (Starter/Pro/Studio/Bundle/Top-up). Paddle links still `REPLACE_*`
  placeholders; email-checkout mailto wired to
  sales@deletedproof.northforgelabs.dev.
- `functions/api/stripe-webhook.js`: handles exactly 3 event types —
  `checkout.session.completed` (mint DP2 key → D1 hash row → Resend
  email; top-up branch credits the ledger), `charge.refunded`
  (revoke by payment_intent + credit reversal),
  `checkout.session.async_payment_failed` (revoke by session).
  Signature verification (`_lib/stripe-signature.js`), idempotency via
  `webhook_events` table, honest degraded responses when migrations
  are missing (`stripe-webhook.js:152`). Paddle webhook equivalent exists.
- Credits ledger: top-up +500 idempotent on session id, refund
  reverses min(500, balance), balance endpoint repairs Clerk metadata
  drift (`docs/credits-ledger.md`, migration 0008).
- Billing portal endpoint exists but **refuses live keys by design**
  (`functions/api/billing-portal.js:93-94`); test-mode proven only.

Missing / blocking:
- **No webhook endpoint registered in Stripe** (either mode), no
  `STRIPE_WEBHOOK_SECRET(_SANDBOX)`, no `STRIPE_SECRET_KEY`,
  `LICENCE_ED25519_PRIVATE_KEY` unset (#27 route undecided),
  `RESEND_API_KEY` unset + domain unverified, migrations 0004/0005/0008
  unapplied. Until all land + sandbox proof: live buyers get nothing.
- **Subscriptions not built** (decided main model, #33): no recurring
  prices/links (monthly $9/$19/$49, annual $90/$190/$490), no
  `customer.subscription.*` / `invoice.payment_*` webhook handling
  (grep: zero), no migration 0006 (subscription id/status/period end),
  no lapse/grace logic (tier to period end, 7-day grace, effective
  tier = max(sub, one-time pack)), portal config has sub
  cancel/plan-change OFF, pricing.yaml/config.js have no
  billing-period dimension, pricing page sub buttons are placeholders
  (`web/pricing-ui.js:114` "Subscriptions coming soon").
- **Trial/sample passes (#34) not built**: pricing page buttons
  disabled (`web/pricing.html:73-76`); no expiry column (migration
  0007 reserved), no once-per-account enforcement, no $0.50/$1/$5
  Stripe prices.
- Zero-paste linking missing: checkout doesn't capture Clerk user id;
  guest purchase claims by email not implemented end-to-end
  (link-licence.js still paste-a-key + Clerk session verify).
- Top-up buyers get no receipt email (Stripe receipt + dashboard only).
- Sales-tax decision open (#28): live links charge no tax
  (`automatic_tax` off, no tax codes) — gates volume.
- Test catalog is Pro-only: sandbox proof needs Starter/Studio/
  Bundle/Top-up test products+links too.
- Refund handling is solid for one-time; subscription refund/proration
  and dispute (`charge.dispute.created`) handling absent — a chargeback
  currently doesn't revoke anything.

## 5. Clerk

- Dev instance only ("Socialz", beloved-gazelle-4678); prod-host guard
  (in post-merge batch) makes prod sign-in show "coming soon" instead
  of silently using dev. Preview sign-in verified working.
- Sign-in config: email code + Google (shared creds) + username +
  password ≥15; phone/passkeys/MFA/Web3 off. Unconfirmed: bot sign-up
  protection toggle, session settings, sign-up restrictions, allowed
  origins for preview hosts.
- Linking: paste-key link works in code (`link-licence.js` verifies
  Clerk session via Backend API); linked tier auto-applies on sign-in
  after first link. Zero-paste (checkout → account) and email-claim
  not built (see §4). Key hidden from dashboard — decided, partially
  implemented (dashboard rework pending in #33).
- Test-user plan: no test users exist (0 users); email-code flow never
  exercised end-to-end with a real inbox.
- Prod switch checklist: create production instance → set
  `CLERK_PUBLISHABLE_KEY` (pk_live) in Production env + prod
  `CLERK_SECRET_KEY` → configure Google OAuth with own credentials
  (shared creds are dev-only) → allowed origins (all 6 hosts) →
  bot protection on → rename app from "Socialz" → create admin + test
  users → verify sign-in/sign-up/email-code on prod + preview still
  on dev keys → apply migration 0002 → confirm guard no longer blocks.

## 6. Limits/quotas UX

- Present: tier badge + caps line, limit input max, export gating,
  keyword gate, deleted-diff gate dialog with prices, credits balance
  display (`web/credits-ui.js`, wired in batch), evidence usage on
  dashboard with local fallback, honest per-source failure notes
  (console.js:305,318), 429 copy for Ghostarchive/Common Crawl.
- Missing: usage meters vs caps (searches today, batch used,
  fetch_text used) — dashboard shows tier/credits/evidence but not
  consumption against caps; cap-hit upgrade prompts are gate dialogs
  only at feature boundaries, no "you hit 25 — Starter gets 250"
  moment after a truncated result set; no warning before evidence
  reports run out; subscription state (renewal date, cancel) nowhere
  in UI; suspended/lapsed states have no UI copy at all.

## 7. Security / privacy

- Good: no `console.log` in Functions (handles not logged server-side);
  licence keys stored as SHA-256 hash only; webhook signature
  verification; param allowlists on all proxies; token params never
  forwarded upstream; security headers + CSP in `web/_headers`
  (frame-ancestors none, nosniff, referrer policy); secrets only in
  Pages env vars; DP1 demo keys labelled.
- Gaps:
  - CSP `script-src 'unsafe-inline'` — needed today, weakens XSS
    posture; revisit with nonces/hashes.
  - `/api/live-check` fetches user-supplied URLs (`checkOne(url)`,
    live-check.js:47ff) — host allowlist only decides the oEmbed path;
    confirm generic fetch can't be aimed at internal/metadata
    addresses or arbitrary sites as an open fetcher (SSRF/abuse).
  - Proxies are open relays to the four archives with caller-chosen
    URL patterns (by design for a search product, but combined with
    no rate limit = free scraping infrastructure on our budget/IP).
  - `Access-Control-Allow-Origin: *` on /api/cdx — other sites can
    embed our proxy; consider origin restriction to our hosts.
  - Clerk secret + licence private key handling: private key file
    `.licence-keygen.txt` on the VM (chmod 600, gitignored) — shred
    after env set (#27); no rotation runbook.
  - Admin surface: none exists yet — when built (§3), it must not
    rely on obscurity.
  - Privacy copy promises (public posts only, no handle logging,
    FCRA) are in trust.html; ensure analytics (when token set) and
    any future rate-limit counters store IPs hashed/short-retention
    to stay consistent with the promise.

## 8. Ops

- Migrations to apply (D1 `wayback-social-licences`), in order:
  0002 users → 0003 evidence_report_logs → 0004 stripe_customer_id →
  0005 stripe purchase columns → 0008 credit_ledger. (0001 applied.
  0006 subscriptions + 0007 trial expiry reserved, not written.)
  Note the numbering gap will confuse; keep 0006/0007 reserved as planned.
- Env vars/secrets unset: `LICENCE_ED25519_PRIVATE_KEY` (#27),
  `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
  `STRIPE_WEBHOOK_SECRET_SANDBOX`, `STRIPE_PRICE_IDS`,
  `STRIPE_PORTAL_CONFIGURATION`, `RESEND_API_KEY`, `LICENCE_SECRET`,
  `PADDLE_*` (if Paddle kept), R2 S3 secrets (`R2_*` /
  `PACKS_BUCKET` path), prod `CLERK_PUBLISHABLE_KEY` + prod
  `CLERK_SECRET_KEY`. Set: Clerk dev secret, Turnstile site+secret,
  `TURNSTILE_DISABLED=1`, `LICENCE_ED25519_PUBLIC_KEY`, `RESEND_FROM`.
- Monitoring/analytics: Web Analytics blocked (403 scope; needs
  invite acceptance #30 or re-auth); analytics.js token-gated, not
  live; no error alerting on webhook failures (a failed mint is
  silent — buyer emails support); no uptime check on the 6 hosts or
  MemGator beyond its health timer; SEO weekly report overdue
  (due 2026-12-03).
- Rollback: known-good prod deployment recorded (b522080d pre-merge;
  update after this batch lands); rollback via Pages API documented
  in docs/deploy-prep.md §6. D1 migrations are additive — rollback of
  code is safe; no down-migrations written (acceptable, note it).
- MemGator: single VM dependency, /etc wiped on restart, manual
  recovery; tunnel token unrotated. Acceptable for launch, fragile.
- GitHub App not installed (#11): pushes via browser upload — slow,
  error-prone for 100+-file batches; one John click fixes it.

## 9. Test coverage

- Strong: 21 Python test files (183 tests), 35 node test files
  (web + functions, incl. webhook 13 + refunds, credits harness,
  middleware 845 checks, CSP test), 17 E2E files (~132 tests).
  Flaky DP2 tamper test root-caused + fixed.
- Gaps: no tests for rate limiting / server-side caps / suspension
  (features don't exist); subscription lifecycle untested (unbuilt);
  trial expiry untested (unbuilt); Clerk email-code flow never tested
  live; Stripe sandbox end-to-end (pay → webhook → key → dashboard)
  never run — the single most important untested path; live-search
  E2E blocked by Turnstile in cloud browser (now off — retest);
  load/abuse behaviour of proxies untested; R2 packs upload live path
  untested (secrets unset).

---

## Prioritized build list

### P0 — blocks prod

1. **Apply D1 migrations 0002→0003→0004→0005→0008** (live). Where:
   migrations/*.sql, Cloudflare API. Effort S. Verify: schema read-back
   + evidence-usage/credits endpoints stop returning degraded errors.
2. **Licence private key into Pages** (#27 route decision, then set
   `LICENCE_ED25519_PRIVATE_KEY` both envs, shred local file).
   Effort S (decision) + S. Verify: sandbox mint → DP2 key verifies
   via /api/licence-check.
3. **Stripe webhook go-live**: register endpoints (test first),
   set `STRIPE_WEBHOOK_SECRET(_SANDBOX)` + `STRIPE_SECRET_KEY`,
   complete test catalog (all 5 products test mode), sandbox proof
   pay→mint→email→dashboard, then live endpoint. Where:
   functions/api/stripe-webhook.js (built), Stripe dashboard/API.
   Effort M. Verify: sandbox purchase end-to-end + refund revokes.
4. **Resend live**: account, domain verification (SPF/DKIM),
   `RESEND_API_KEY`, Email Routing for sales@ inbound. Effort S–M
   (John steps + DNS via API). Verify: sandbox purchase email arrives.
5. **Server-side cap enforcement + /api/cdx limit clamp**: resolve
   tier from licence key / Clerk session on cdx/arquivo/ghostarchive/
   commoncrawl/live-check; clamp limit to tier archive_limit
   (anonymous = free 25); gate keyword mode Pro+, live-check
   Starter+. Where: functions/api/*.js + new functions/_lib/tier.js.
   Effort M. Verify: curl without key capped at 25; with Pro key 2,500.
6. **Rate limiting**: Cloudflare WAF rate rule on /api/* per IP now;
   D1 coarse counters per IP/user with the caps work. Effort S (WAF)
   + M (counters). Verify: scripted burst gets 429, normal search fine.
7. **Clerk production instance** + prod keys + Google OAuth own creds
   + allowed origins + bot protection + test users + email-code proof
   (checklist §5). Effort M (John dashboard steps). Verify: sign up on
   prod host, code arrives, dashboard shows account.
8. **Subscription build** (#33): recurring prices/links test→live,
   migration 0006, webhook sub/invoice events, lapse/grace/effective-
   tier logic, portal live (lift sk_live refusal, sub cancel/change
   ON), pricing.yaml period dimension + pricing page wiring,
   zero-paste linking + email-claim. Effort L. Verify: sandbox sub
   subscribe→tier up, cancel→lapse at period end, failed payment→grace.
9. **Sales-tax decision** (#28) before live volume. Effort S (John).
10. **Suspension mechanism** (§3): status columns, verify-path checks,
    admin endpoint, Clerk ban wiring. Effort M. Verify: suspend test
    user → search/dashboard/licence-check all refuse; unsuspend restores.

### P1 — launch quality

11. Trial/sample passes (#34) or remove disabled buttons: migration
    0007 expiry, once-per-account, $0.50/$1/$5 prices, prod user test.
    Effort M. Verify: trial key expires server-side; second claim refused.
12. Usage meters + cap-hit upgrade prompts + sub state in dashboard
    (§6). Effort M. Verify: free user hitting 25 sees Starter prompt.
13. Web fetch-text spend point (replay-text proxy + credits draw-down
    on web). Effort M. Verify: fetch past included cap debits 1 credit.
14. Seats: implement (invite by email, seat count enforcement) or
    drop "5 seats" from Studio copy. Effort M / S. Verify accordingly.
15. R2 packs live: S3 token + secrets + lifecycle (30d/365d) + live
    upload test (#5). Effort S–M.
16. Chargeback/dispute webhook handling + top-up receipt email +
    webhook failure alerting (email on mint failure). Effort S–M.
17. Re-enable Turnstile after secret-pairing proof (domains fixed);
    keep kill-switch. Effort S. Verify: live search passes bot check
    in a real browser; then remove TURNSTILE_DISABLED.
18. Web Analytics + Search Console/Bing (#10, needs #30 or re-auth);
    SEO report catch-up (#14). Effort S (John sign-ins).
19. live-check SSRF hardening + cdx CORS origin restriction +
    cdx timeout. Effort S.
20. GitHub App install (#11, John click) — unblocks connector pushes.
    Effort S.

### P2 — polish

21. CSP unsafe-inline removal (nonces/hashes). Effort M.
22. Multi-archive batch (batch is Wayback-only today). Effort M.
23. Dashboard account-first rework completion (key fully hidden,
    billing management UI). Effort M. (Partly in #33/P0-8.)
24. MemGator resilience (auto-recovery without proxy-cred session,
    token rotation). Effort M.
25. Rename/name lock (#1/#2), Paddle completion or removal, Actions
    version bumps, docs/tracker reconciliation. Effort S–L (John calls).

---

## Proposed build order (batchable rounds)

- **Round A — close the money path (one-time packs):** P0-1,2,3,4 +
  test catalog. Push → preview → sandbox proof → merge → live proof
  with $0.50-class checks per John's authorization. Exit: a stranger
  can pay and receive a working key + email, refund revokes.
- **Round B — enforcement:** P0-5,6 + P1-19. Push → preview curl
  proofs (caps, 429s) → merge → live curl proofs. Exit: tiers mean
  something server-side; proxies can't be drained.
- **Round C — accounts:** P0-7 (Clerk prod), P0-10 (suspension),
  zero-paste linking (from P0-8). Exit: real users sign up on prod;
  abuse can be shut off.
- **Round D — subscriptions:** P0-8 remainder + P0-9 decision.
  Sandbox lifecycle proof (subscribe/renew/cancel/lapse/grace/refund)
  before live prices. Exit: main model sellable.
- **Round E — launch quality:** P1-11..18 as capacity allows, full
  validation (pytest/node/E2E/live search/Stripe/Clerk), then the
  live-keys switch John described: Stripe live webhook + portal,
  Clerk live keys, Turnstile back on, prod user test with real
  small charges reported.

> Update 2026-12-11 ~04:32 EST (after audit): D1 migrations 0002/0003/0004/0005/0008 APPLIED live and verified (tables users, evidence_report_logs, credit_ledger; licences gained stripe_customer_id/session_id/payment_intent/price_id). Stripe connector sign-in expired — reconnect link sent to John. Batch push to develop in progress (browser upload).
