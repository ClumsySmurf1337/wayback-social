# GitHub issue audit — 2026-12-11

Repo: ClumsySmurf1337/wayback-social. Source: live `list_issues`
(state OPEN) via the GitHub connector, 2026-12-11 ~17:35 EST.
**28 open.** Nothing closed by this audit — classifications only.
Evidence bar (push discipline): local-only never closes an issue;
"done" below means merged to prod and/or live/sandbox-verified with
the cited evidence. Detail: `docs/issue-tracker.md`,
`docs/prod-readiness.md`, `TEST-REPORT.md`.

Counts: **15 done-with-evidence · 7 John-decision/action · 6 backlog.**

## Done with evidence (closeable, with comment citing evidence)

| # | Issue | Evidence |
|---|---|---|
| 33 | Customer dashboard + billing, licence tied to Clerk | Account-first dashboard merged PR #40 (`64104ade`); zero-paste linking via `client_reference_id`; billing portal accepts Clerk Bearer; sandbox Pro sub active in D1 (`sub_1UlXHYGnFHTsoY17tdOlNRwu`) 2026-12-11 |
| 32 | Text-fetch credits ledger | Migration 0008 live; sandbox top-up + Pro monthly = 1,500 credits in D1 ledger verified 2026-12-11; dashboard balance wired; pytest 183 green |
| 29 | Replace sales@example.com placeholder | `sales@deletedproof.northforgelabs.dev` wired in `web/config.js` + `web/trust.html`; zero `sales@example.com` in web/ (grep 2026-12-11). Resend inbound is a separate open item, not this placeholder |
| 27 | LICENCE_ED25519_PRIVATE_KEY storage route | Route settled: Cloudflare Pages env (both envs); keypair rotated 2026-12-11 after secret-wipe incident, public key in env, sandbox minting proven via webhook purchases. Remaining hygiene: shred local `.licence-keygen.txt` after mint proof |
| 26 | CLI diff not tier-gated on free | `wayback_social/commands/diff.py` refuses free ("Deleted diff needs the Starter plan or higher") before fetch; tests green |
| 25 | Dev server missing /api/licence-check, /api/packs-upload | `scripts/dev-server.mjs` imports/routes both (+ stripe-webhook); probed 405/503/400 honestly |
| 24 | --limit help reads as total, applies per pattern | Help now "Max CDX results per URL pattern" in archive/diff/batch commands (grep verified) |
| 23 | Stripe webhook: live buyer gets no licence | `functions/api/stripe-webhook.js` live; v4 endpoints sandbox `we_1UlX4yGnFHTsoY17bW3kv7bW` + live `we_1UlX50GW6yc5Tf5G08kAVDyn`; 4 sandbox purchases fulfilled + D1-verified 2026-12-11 (Starter licence, Pro sub, Taster pass, credits) |
| 22 | Copy says "Wayback" + CLI bleed | Source-name sweep merged (PR #38/#39): zero "Wayback" in index/pricing/dashboard (grep 2026-12-11), public UI says "ArchiveCheck index", no CLI mentions for web users |
| 20 | Server-side per-subdomain titles + meta | `functions/_middleware.js` rewrites title/meta per host incl. clean URLs; prod E2E 2026-12-11 all 5 subdomains 200 with correct branding |
| 18 | All-network search in web console | Broad search checks all 14 networks every tier, tier shows 2/7/all with locked teaser — merged PR #42; `web/modes.test.js` 23/23 |
| 15 | Evidence-report usage counting | Migration 0003 live; conditional increment (race fixed 2026-12-11), pass-first then Studio-sub consumption, dashboard display; node tests green |
| 13 | Subdomain hostname routing | Apex + app./verify./osint./legal. live 200 with per-brand UI, prod E2E 2026-12-11 |
| 12 | Split cli.py (553 lines) | `wayback_social/cli.py` now 56 lines, commands in `wayback_social/commands/`; pytest 183 green |
| 11 | Install Muse GitHub App | Connector `push-files` works repeatedly 2026-12-11 (develop commits `1d4d8b3`, `20698de`, `de3cc10`, `6a67d03`, `843d39c`; PRs #39–#43 created/merged via connector) — App evidently installed |

## John-decision / John-action (blocked on John, not on code)

| # | Issue | What John must do |
|---|---|---|
| 34 | Trial + $0.50 live-check + prod user test | Built + sandbox-proven (passes/trial, migration 0007 live). Remaining: live $0.50 Sample purchase + refund with his card (Wallet/takeover, never chat numbers), then $1/$5 per prod test plan |
| 30 | Secondary Cloudflare member login | Accept clumsysmurf34@gmail.com Administrator invite (sent 2026-11-27, pending), set password |
| 28 | Stripe sales-tax decision | Decide tax treatment; live links currently no `tax_code`, `automatic_tax` off — gates live volume |
| 10 | Search Console + Bing + Web Analytics + launch posts | Content/SEO fixes done (og.png local, sitemap, guides); John clicks: Search Console domain verification, Bing import, Web Analytics toggle. Posting approved, runs after prod E2E passes |
| 5 | R2 buckets + presigned upload + retention | Buckets live, upload/download + quotas built (migration 0011); John pastes R2 S3 secrets — until then cloud packs return 503 in prod |
| 2 | Buy production domain + org + PyPI + USPTO | Deferred by canonical decision (b); archivecheck.com not bought, umbrella name not formally locked — John's call + purchase |
| 1 | Lock final name + rename everywhere | Needs 4 decisions: licence prefix DP vs AC, Python import name, Pages project rename, GitHub org |

## Backlog (real work/verification left, no John decision needed first)

| # | Issue | State / next step |
|---|---|---|
| 31 | MemGator health-check timer after reboot | Stack recovered repeatedly; VM restarts wipe /etc units. Verify timer + public URL after latest restart; tunnel-token rotation needs John's explicit call |
| 14 | Weekly SEO/analytics report | First report 2026-11-26; next was due 2026-12-03 — overdue. Run `scripts/seo_check.py`, needs Web Analytics (#10) for full format |
| 8 | Common Crawl async + MemGator + Ghostarchive + YouTube key | Ghostarchive/Common Crawl/Arquivo wired as sources; YouTube parked by John 2026-11-26 (key valid); CC async job + MemGator durability remain |
| 6 | Clerk login (Phase 2) | Prod instance created, DNS added, CSP fix merged PR #39, sign-up form opens on prod. Not done until prod sign-up E2E completes signed-in (running 2026-12-11) + dashboard checks (sessions timeout, bot sign-up, Google OAuth prod creds) |
| 4 | Paddle webhook → mint → D1 → Resend | Webhook built; Paddle secrets/account never supplied and Stripe is now primary — decide keep-as-alternative vs close as superseded by #23 (needs John's word to close that way) |
| 3 | Real Paddle checkout links | `REPLACE_PADDLE_*` still in `web/config.js`; Stripe live links are the real checkout. Same superseded-or-keep question as #4 |

## Notes

- #3/#4 could move to done/superseded if John confirms Stripe-only;
  until then they stay backlog, not silently closed.
- #6 is one E2E pass away from done-with-evidence.
- #34 is one live $0.50 purchase + refund away from done.
- Auto-search issue drafts (`docs/issues-draft-auto-search.md`) were
  never filed (filing A timed out) — do not file without John's say-so;
  not counted above.
