> Docs hygiene status (2026-12-15): gap log → GitHub. Filed #108 (Stripe key); 21 payloads ready in `issues-ready-2026-12-15.md`, not yet filed. This doc is evidence/status only, not a second backlog.

# ArchiveCheck prod gates + marketing readiness — 2026-12-15 (left-off)

Independent verify pass (builder ≠ verifier for this pass; no site code
changed, no charges, no posting, no pushes). Freeze stands: mockups/site
resume = John's explicit decision, not resumed. Older docs superseded
where noted: `prod-gap-audit.md` (2026-12-11) and
`marketing-gates-2026-12-14.md` predate PR #93–#107, Resend verification,
Turnstile re-enable, $0 Sample proof — do not quote them as current.

## Verified live / truth (2026-12-15 ~19:44 EST)

- Deploy truth: Cloudflare Pages `deletedproof` production deployment
  65476dd4, branch main, commit d9b6224055a3ca2221826249ff6e7004a1e9fafe
  (merge PR #107), stage deploy = success, created 2026-12-14T21:15:49Z.
  Preview = develop 01d664d, success. GitHub main HEAD = same d9b6224;
  main `web/index.html` asset = 20261215e, matching local tree. Local
  tree is not a git checkout — commit truth came from GitHub + Cloudflare.
- 5 hosts live (text fetch, crawled 2026-12-16 00:44 UTC), correct
  per-brand titles, no upstream source named in fetched copy:
  deletedproof… (ArchiveCheck), app… (DeletedProof), verify…
  (HandleHistory), osint… (PostTrace), legal… (PastProof).
  Free copy consistent: 10 captures, all 14 checked / 2 shown.
- /pricing live: trial, $0.50 Sample, $1 Taster, $5 Week Pro, subs
  $9/$19/$49, annual $90/$190/$490, $15 top-up, 7-day grace, timing
  copy (single 20–120s, all-networks a few minutes).
- /sample live: dated 14 Dec 2026, labelled not-live, 1 verified
  capture, unknown ≠ deleted, honest limits. /terms live: Northforge
  Labs LLC, refunds, FCRA/not-a-consumer-report, seats claim (below).
- Sitemap live: 22 URLs incl. 4 subdomain roots, terms/privacy;
  lastmod 2026-12-11 (most) / 12-14 (sample/terms/privacy) — stale.
- og-apex.png present in main (binary) + referenced; per-brand og
  images exist locally. Live image content-type not text-fetchable —
  browser check owed.
- Env var NAMES present (values never read): production + preview both
  have Clerk secret/publishable, Clerk webhook secret (prod
  CLERK_WEBHOOK_SECRET, preview …_SANDBOX), Stripe secret (prod
  STRIPE_SECRET_KEY, preview …_SANDBOX), Stripe webhook secret,
  price IDs, portal config, Resend key/from, Turnstile site/secret,
  licence keys, admin secret. TURNSTILE_DISABLED absent both envs =
  bot check enabled. Presence ≠ validity (see Stripe 401 gate).
- Tests (local, this pass): pytest 280 passed / 1 skipped (venv;
  system python has no pytest). Node: 294 tests pass / 0 fail
  (web/*.test.js + functions/api/*.test.mjs + functions/_lib/*.test.mjs).
  Includes tiers-audit (17), seats (6, licence-key path), stripe/clerk
  webhook suites. Local green ≠ live proven.

## Gates — status, exact unblock

1. **Stored Stripe key 401 (sev3, marketing blocker).** Memory:
   stored STRIPE_SECRET_KEY reported invalid 2026-12-14; $0 Sample
   proof used a connector-created session, so it did NOT prove the
   stored key. Server-side Stripe calls (checkout creation, portal,
   proof sessions) depend on it. Unblock: John re-pastes a valid live
   restricted/secret key into Pages production STRIPE_SECRET_KEY
   (write-only, never in chat), then a read-only server call proves
   200 (not 401). Do not work around.
2. **$0.50 live card proof + refund (sev3, marketing blocker).**
   $0 proof ≠ real charge. Authorized small checks exist in canon,
   but this track ran none. Unblock (John gate, after #1): buy $0.50
   Sample as a real user on prod → webhook → pass active on dashboard
   → refund → pass revoked; report charge + refund IDs. Then $1/$5
   only if John still wants them. No marketing before this or John's
   recorded acceptance of launching without it.
3. **Browser sign-out→sign-in + search past bot check (sev3).**
   Not proven; this agent cannot live-browser. Exact checks owed
   (one visible browser, tabs not windows, fresh profile):
   a. Each of 5 hosts signed-out: home/sample/limited search shell,
      no dashboard tabs, no login flash, footer Terms/Privacy +
      Northforge Labs LLC, sample only on home.
   b. Prod: sign up (email-only, 8-char min) → dashboard landing;
      sign out → signed-out shell (no recursion, no empty modal);
      sign in again (email + Google) → dashboard, plan shown.
   c. Preview (develop.deletedproof.pages.dev): same Google/email
      cycle on dev Clerk instance.
   d. Free search past Turnstile on all 5 hosts (single-network
      handle with known captures + one all-networks): results dated,
      deleted highlighted, didn't-answer shown as didn't-answer
      (never 0), snapshot opens in own /api/snapshot viewer with no
      upstream name/link visible.
   e. Signed-in search skips Turnstile (verified JWT path); admin
      account shows no caps / no No-paid-plan / no upgrade prompts.
   f. og:image URL returns image/png in browser; pricing checkout
      buttons open Stripe in new tab (stop before paying except #2).
   g. Mobile 390px + desktop: no overlap, 44px targets, dashboard
      tiles (evidence/seats/credits) correct per tier.
4. **UI acceptance / freeze (sev3, John decision).** Mockups v1–v3
   rejected; PR #98–#107 fixes reported live but John has not
   accepted UI/copy, and site work is frozen. Marketing screenshots/
   Product Hunt assets must not be made from unaccepted UI.
5. **Top-up credits unspendable on web (sev3 claim risk).** Code:
   /api/credits/spend exists, no web caller found; CLI is internal
   only. Pricing sells $15/500 credits to web users ("balance shows
   on dashboard") with no web spend point. Fix web replay-text spend
   or soften copy before marketing the top-up. (Tiers-audit confirms
   ledger math only.)
6. **Studio seats for subscription buyers (sev2).** Seats enforced
   only on licence-key linking (seats.test.mjs 6/6); no invite/seat
   mechanism found for account-first Studio subs, yet pricing/terms
   claim 5 seats / up to 5 accounts. Implement or qualify copy.
7. **Partial refund revokes everything (sev2).** stripe-webhook
   charge.refunded revokes licence/pass/credits by payment_intent
   with no amount_refunded check — a partial goodwill refund kills
   the plan. Decide policy + guard (full-refund-only revoke) + test.
8. **Clerk webhook delivery (sev2).** Secrets present prod+preview,
   endpoint fail-closed/idempotent/out-of-order-guarded + tested
   locally; live delivery (200 in Clerk Message Attempts, users row,
   duplicate replay) not evidenced. Impact bounded: sign-in/checkout
   unaffected, row also created on link/claim. Verify in Clerk
   dashboard (browser/John) — do not claim synced until seen.
9. **Broad benchmark limits (sev2).** Last full run: @jack 9/14 in
   4m00s (pre-fix); fixes shipped since (Arquivo cdx fallback, cap,
   early-exit, all-sources × 14, P0 handle/verdict fixes) but no
   re-benchmark on current prod. Common Crawl flaky/didn't-answer;
   Google/Bing cache not free-available, not claimed; MemGator is a
   VM-tunnel dependency (restart = 530 until stack restarted).
   Before any speed/coverage claim: re-run broad benchmark in real
   browser, record per-network answered/empty/didn't-answer + time,
   state Worker-request cost first. Pricing timing copy is the only
   claim currently safe.
10. **SEO consoles / clicks (sev2).** Code-side done (robots,
    sitemap, meta, JSON-LD, guides, og). No evidence Search Console
    domain property verified, sitemap submitted, Bing imported, or
    Web Analytics enabled — all John clicks (docs/seo-john-steps.md,
    ~10 min, Google first for Bing import). No clicks/impressions
    data exists to report; do not estimate. Sitemap lastmod bump
    owed on next content deploy (sev1).
11. Sales tax: replicate proven recipe (no tax_code, automatic_tax
    off) and flag — unchanged, John decision before volume.
12. Cloudflare billing/spending limit: John's check (9k Worker
    req/2d ≈ 4.5% of free 100k/day at last report; free cap stops
    rather than bills).

## Marketing readiness checklist

Ready (drafts/assets exist, nothing posted):
- [x] Sample report, terms/privacy, honest-limits/trust copy live
- [x] Drafts: docs/marketing-drafts-ready.md (AlternativeTo, SaaSHub,
      Product Hunt, Indie Hackers, Reddit) + launch-marketing.md
      channel rules/sequence; honest-claims rule in both
- [x] Pricing facts in drafts match live pricing (re-check at post time)
- [x] Contact via product domain (sales@deletedproof…), Resend
      verified + sending proven per memory 2026-12-14
- [x] og images in repo; guides for SEO long-tail

Blockers before ANY public post (sev3): gates 1, 2, 3, 4 above;
gate 5 if top-up mentioned. John approves copy + posting per channel
(drafted ≠ approved ≠ posted); HN draft must be rewritten by John
(generated text banned); r/OSINT launch post likely disqualified
(paid tiers) — participate only; never ask upvotes; disclose maker.

Sequence once unblocked (from launch-marketing.md): SEO consoles +
GitHub topics → AlternativeTo/SaaSHub (long queues) → Indie Hackers /
r/indiehackers → OSINT directories → Product Hunt (assets from
accepted UI, aged account) → Show HN last (free search fast that day,
bot-check/rate limits watched). Soft-launch first; measure sign-ups
≠ paying customers; report only measured numbers.

## Severity counts (this pass)
sev4 = 0 · sev3 = 4 (Stripe key+card proof counted as one money-path
gate pair listed separately above as 1+2, browser auth/search, UI
acceptance/freeze, top-up spend) · sev2 = 5 (sub seats, partial
refund, Clerk webhook delivery, broad benchmark, SEO consoles) ·
sev1 = 2 (sitemap lastmod, superseded docs not marked in-file).
Marketing sign-off blocked while sev3 > 0.

## Left-off
Prod = main d9b6224 / asset 20261215e, 5 hosts up, tests green local.
Next integrator actions in order: (1) John re-pastes Stripe key →
prove 200; (2) browser checks 3a–3g; (3) $0.50 proof + refund;
(4) John UI/freeze call; (5) fix/qualify top-up + seats + partial
refund in one batched push (full validation, no partial pushes);
(6) broad re-benchmark; (7) SEO console clicks; then marketing
sequence. This file is local-only (tree not a git checkout) — push
with next batch if John wants it in repo.
