# Prod readiness — ArchiveCheck (wayback-social)
Updated 2026-12-11. Gate: full validation -> report to John -> full
testing together -> switch live keys -> $0.50/$1/$5 live checks.

## Built + locally green (42 node test files, pytest 183/1)
- [x] Multi-page site, subdomain brands, clean URLs, SSR titles
- [x] Auto-search all sources, merged caps, per-source filter (Research)
- [x] Bot check kill-switch (OFF; root cause = widget domains, fixed;
      re-enable after secret-pairing proof at live switch)
- [x] Server-side tier caps/clamps, keyword Pro+ + live-check Starter+
      gates, D1 rate limits, CORS own-hosts, CDX timeout
- [x] Credits ledger (#32), dashboard balance, CLI --fetch-credits
- [x] Subscriptions backend (#33): lifecycle, grace, lapse, monthly
      credits, Studio reports/month, dispute revocation, zero-paste link
- [x] Suspension: admin endpoint (ADMIN_SECRET), enforcement, Clerk ban,
      audit log, pre-emptive email ban
- [x] Trial/passes (#34): 7d trial, $0.50 Sample, $1 Taster, $5 Week Pro,
      once-per-account in DB, evidence account consume
- [x] Sandbox Stripe catalog complete: one-time x5, subs x6, passes x3
- [ ] Studio seats enforcement (building)
- [ ] Batch 2 push -> preview validation -> merge -> live validation

## Live state
- Migrations applied: 0001-0005, 0008. Pending apply: 0006 subs,
  0007 passes, 0009 suspension, 0010 rate limits (approval card).
- Env set: Clerk dev secret, licence public key, RESEND_FROM,
  Turnstile site/secret + DISABLED=1. Pending: STRIPE_PRICE_IDS,
  APP_URL (same card), LICENCE_ED25519_PRIVATE_KEY (John keypair),
  ADMIN_SECRET (John), RESEND_API_KEY (John Resend acct + domain),
  STRIPE_WEBHOOK_SECRET_SANDBOX (John endpoint), STRIPE_SECRET_KEY,
  prod Clerk keys (live switch), STRIPE_PORTAL_CONFIGURATION (live).

## John steps (blockers)
1. Tap approval card: migrations + env patch.
2. Keypair: generate Ed25519, private -> Pages env both envs as
   LICENCE_ED25519_PRIVATE_KEY (secret), send public key to set via API.
3. ADMIN_SECRET -> Pages env both envs (secret).
4. Stripe sandbox webhook endpoint -> https://develop.deletedproof.pages.dev/api/stripe-webhook
   events: checkout.session.completed, checkout.session.async_payment_failed,
   charge.refunded, charge.dispute.created, customer.subscription.created,
   customer.subscription.updated, customer.subscription.deleted,
   invoice.payment_succeeded, invoice.payment_failed.
   Secret -> Preview env STRIPE_WEBHOOK_SECRET_SANDBOX.
5. Resend: account, Sending API key, verify domain DNS, key -> env.
6. WAF rate-limit rule approval (30 req/10s/IP on /api/*).
7. GitHub App install (#11) for connector pushes; clumsysmurf34 invite (#30).

## Decisions for John
- Sales tax #28 (recurring billing — matters before live volume)
- Annual sub credits 12x upfront vs monthly drip
- Sub/trial buyers get no licence key (account-only entitlement)
- Chargeback doesn't claw back granted credits
- Refunded intro pass still counts as used
- Pricing default period (monthly now), contact email address
- Rename #1 (ArchiveCheck formal), auto-search issue filing

## Live switch sequence (after joint full testing)
1. Live Stripe: sub + pass catalog, webhook endpoint (prod host),
   portal config cancel/plan-change ON, secrets, STRIPE_PORTAL_LIVE_OK=1,
   fill REPLACE_STRIPE_LIVE_* links in web/config.js.
2. Clerk prod instance: Google OAuth own creds, allowed origins all
   hosts, rename from Socialz, prod keys both envs (preview keeps dev).
3. Turnstile: remove TURNSTILE_DISABLED, config enabled:true, live
   search test; regenerate secret if challenge fails.
4. Prod user test: $0.50 Sample -> refund+revoke, $1 Taster, $5 Week
   Pro (net $6.00), every charge reported. Live $15 top-up needs
   fresh say-so.
5. Web Analytics + Search Console, validation videos, issue closes.
