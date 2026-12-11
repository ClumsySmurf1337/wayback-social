# Issue tracker — all GitHub issues, live state

Last reconciled: **2026-11-27 ~10:54 EST (15:54 UTC)** against the live GitHub list
(30 open, 1 closed) and the local tree — Track S round. New since 10:35 EST:
**Track N COMPLETE** (live Stripe products/links/portal config, all HTTP 200);
9 new issues filed via the connector (#23–#31); deploy flow LOCKED (develop →
preview, main → production, PR merge); `develop` branch created (942f6b0);
clumsysmurf34 invite sent (pending John's acceptance); Muse-email member plan
tried-and-blocked (closed). Source of truth for statuses: `docs/issues.md` (detail per
issue), `docs/push-readiness.md` (§1–§4), `TEST-REPORT.md` (per-track proof).
This file is the summary — update it every round; do not let it drift from
`docs/issues.md`.

## Priority order — what goes first (Track S, 2026-11-27)

Bar (John): keep building till prod-ready — the full setup test green on
the deployed prod build with zero errors. Sequence: issues → features →
verification.

**Deploy sequence (every push, docs/deploy-prep.md §6):** push to develop
→ preview deploy + regression (§4 live validation + auth E2E slice +
runtime-config check) → PR merge develop → main → production deploy +
regression → update the known-good line in deploy-prep.md §6.
Known-good right now: b522080d (production, main, 942f6b0, success,
2026-11-26 19:27 UTC). If a post-deploy check fails: roll back via the
API (POST /accounts/9ea150e75aa3812cbaea8ae80bfe2f8d/pages/projects/deletedproof/deployments/<known-good-id>/rollback),
verify the site serves the known-good build on all 6 domains, report the
same turn. Deploy-flow end-to-end verification (push → preview; merge →
production) is PENDING the batched push.

1. **#11 GitHub App install (John click)** — unblocks connector pushes;
   until then pushes go via browser web-upload. The batched push carries
   everything DONE-LOCAL.
2. **#23 Stripe webhook (build)** — top live risk: live buyers pay, get
   no key. Waits on #27 + #4 secrets + the batched push. Prove with a
   sandbox purchase first; no live payments at volume until proven.
3. **#27 Licence private-key storage route (John decision)** — connector
   set vs Drive + Mac wrangler. Unblocks #4's secret step, the $1
   sandbox tests, and #23. NOTE: the PUBLIC key
   (LICENCE_ED25519_PUBLIC_KEY) was **SET 2026-11-27 ~10:52 EST by the
   parent** (batched PATCH, both envs, verified by read-back);
   CLERK_SECRET_KEY survived the PATCH intact — the API retains secret
   values sent back type-only.
4. **#28 Stripe sales-tax decision (John)** — gates live payments at
   volume; links already live with no tax.
5. **#29 sales@example.com real address (John)** — one-line fix, rides
   the next push (develop first).
6. **#30 clumsysmurf34 invite acceptance (John)** — open the invite,
   accept, set a password. Dashboard-access fallback; also unblocks Web
   Analytics (or connector re-auth with account-settings.write scope —
   API creation of the RUM site is 403, not possible). Muse-email plan
   tried-and-blocked (closed) — do not retry, do not invite anyone.
7. **#3 Paddle links + $1 sandbox test (John)** — Paddle account /
   products / secrets. Waits on #27.
8. **#31 MemGator timer after second reboot** — reinstall approvals
   timed out twice; reinstall units (sudo, session with fresh proxy
   creds), verify public URL stays 200. Independent of the push.
9. **#24 / #25 / #26 Track R B1/B2/N1 (Track R owns the fix)** — code
   fixes for the next push; B1 needs a policy call (gate CLI diff vs
   declare it free); #25 unblocks dev-server verification of
   licence-check / packs-upload.
10. **#6 Clerk close-out** — Turnstile keys (John to supply), migration
    0002 (approval tap), test users + live email-code flow (waits on
    deploy live; create in the Dashboard or via John's Gmail + aliases),
    production instance (John).
11. **#5 R2 secrets + lifecycle + live upload test (John)** — waits on
    the push.
12. **#15 migrations 0003/0004 (approval taps) + live checks** — waits
    on the push.
13. **#1 / #2 rename + name lock (John decisions)** — deferred by the
    canonical decision (b); blocks nothing launch-critical.
14. **#10 / #14 SEO human steps** — Search Console, Bing, Web Analytics
    (see #30); wait on John's sign-in.
15. **#33 Customer dashboard + billing management (NEW, filed
    2026-11-27)** — licence tied to the Clerk account, account-first
    dashboard, billing portal live, zero-paste linking after purchase.
    **Clarified 2026-11-27: the key is hidden from the website
    dashboard entirely** (receipt for a one-time purchase + the CLI
    credential only). **Open decision for John: one-time packs vs
    Stripe subscriptions** (pricing-model change — not decided here).
    Next-round build after the push lands; depends on #23, #4, #6, #3,
    #32. Licence model agreed: Clerk = identity only, D1 hash = record,
    raw key never stored (full-key re-display needs John's call on
    encrypted storage).

**Cloudflare setup state (Track S, 2026-11-27 — zero live calls made this
round; all values parent-verified cached):** deploy flow locked and
verified live; `develop` branch created; D1 (DB → wayback-social-licences)
+ R2 (PACKS) bindings on both envs; CLERK_SECRET_KEY set both envs;
CLERK_PUBLISHABLE_KEY in Preview only (no prod instance yet);
LICENCE_ED25519_PUBLIC_KEY set both envs 2026-11-27 ~10:52 EST (secret
survived the PATCH intact). Still open: RESEND_* / PADDLE_* /
STRIPE_SECRET_KEY / TURNSTILE_* — need John's values/decisions; RUM/Web
Analytics — 403, blocked on #30 or re-auth scope.
2 deployments exist: production `b522080d` (main, `942f6b0`, success) +
preview `6b1317d4` (develop, `942f6b0`, success, 2026-11-27 15:49 UTC) —
zero failed, nothing to delete. The develop→preview leg is proven live
(branch creation triggered the preview deploy; the URL serves 200).

Status legend: **DONE-LOCAL** = built + verified locally, needs the batched
push + live verification (push discipline: local-only never closes an issue).
**IN PROGRESS** = a track is actively working it. **BLOCKED-JOHN** = needs a
human step only John can do. **OPEN-REMAINING** = work left that no track
has closed yet.

## Closed

| # | Issue | State |
|---|---|---|
| 7 | app. cert stuck pending | **CLOSED** (all 5 custom domains ACTIVE) |

## Open — done locally, needs push + live verification

| # | Issue | Local state | Live check still needed |
|---|---|---|---|
| 9 | Trust & safety page + FCRA + honest limits | DONE-LOCAL (Track A) | trust.html live on all hosts |
| 12 | Split cli.py | DONE-LOCAL (Track A, 7 modules) | CI green on new HEAD |
| 13 | Subdomain routing + osint/legal web UI | DONE-LOCAL (Track A + Track E) | per-host preset + Batch/Diff/Citations live |
| 16 | Remove CLI box | DONE-LOCAL | no CLI text live |
| 17 | Live browser search fails / CORS | DONE-LOCAL (CDX proxy) | /api/cdx end-to-end live |
| 18 | All-network search in web console | DONE-LOCAL | broad search live |
| 19 | Dynamic per-subdomain branding | DONE-LOCAL | brand per host live |
| 20 | SSR per-subdomain titles + meta | DONE-LOCAL, verified (Track H matrix 6×2) | curl title loop, all 5 hosts + apex (docs/ssr-branding.md §4) |
| 21 | Live free search fails (juliawalterz) | DONE-LOCAL, verified (Track H exact case PASSED 02:25 UTC, 36.45s) | replay live on app. with same inputs |
| 22 | Copy says "Wayback" everywhere + CLI bleed | Audit DONE (0 hits); P1–P5 fixes DONE-LOCAL (Track J) + **independently verified: failure-paths 6/6, full E2E 109/109 (2026-11-27 ~03:43 UTC)** — the one failure was a test race (batch wait matched progress text), fixed by the verifier, product proven correct. P5 CLOSED by Track K (single-post-URL mode built, live probe real captures). Host-alias dedup DONE (Track K). Sources line now lists all 4 archives (Track L). **E2E update (Track M round): independent full run on the retargeted tree 131/132 — the 1 failure was a STALE TEST (sitemap host assertion predated the (b) retarget), fixed by Track M, re-run 1/1 green → effective 132/132.** | grep deployed pages incl. failure paths; P1–P5 fixes in deploy |

## Open — done locally, needs push + human follow-up

| # | Issue | Local state | Still needed (human / live) |
|---|---|---|---|
| 3 | Real Paddle links + sandbox test | Stripe TEST link verified 200; **Track N COMPLETE 2026-11-27** (live products/prices/Payment Links + live portal config in acct_1TqN1vGW6yc5Tf5G, REPLACE_STRIPE_* → live links, Stripe = live default, Paddle stays alternative; all 5 links HTTP 200; full record docs/stripe-vs-clerk.md §7, TEST-REPORT.md Track N). Paddle links still REPLACE_*. Stripe portal test side PROVEN (Track L 2026-11-27: test customer + real portal session in test mode; runbook docs/stripe-vs-clerk.md §5). | Remaining: live STRIPE_SECRET_KEY decision (endpoint refuses sk_live_... by design) + Stripe webhook (NEW #23 — live Stripe buyers get no key automatically) + sales-tax answer (NEW #28). John: Paddle account + products + webhook destination + secrets; then $1 sandbox purchase test. |
| 4 | Paddle webhook → Ed25519 → D1 → Resend | DONE-LOCAL (webhook 10/10, Resend wired, email never blocks purchase). **Key ROTATED 2026-11-27** (old private key lost in VM reboot; new pair proven Node-mint → Python-verify) | John: set Pages secrets LICENCE_ED25519_PRIVATE_KEY (new, at .licence-keygen.txt) + PUBLIC_KEY + PADDLE_* + RESEND_*; create Resend account + verified domain; $1 sandbox purchase test. |
| 5 | R2 buckets + presigned PUT + retention | DONE-LOCAL (packs-upload.js 14/14). Buckets **VERIFIED live 2026-11-27** (deletedproof-packs + -staging) | John: R2 S3 API token + R2_* Pages secrets; lifecycle rules (free 30d / paid 365d); live upload test after push. |
| 6 | Clerk login (Phase 2) | DONE-LOCAL (auth.js, link-licence.js, migrations/0002) + **Clerk app EXISTS: "Socialz" (app_3MhAJrLNopBlL17AH8OOXywPnPs, beloved-gazelle-4678.clerk.accounts.dev, Development only), verified 2026-11-27 10:19 EST. Test publishable key IS in web/config.js (enabled: true).** Email (code) + Google (shared creds) + Username + Password ON; Phone/Passkeys/MFA/Web3 OFF; 0 users. | **CLERK_SECRET_KEY SET 2026-11-27 ~10:42 EST** (Cloudflare API; verified live as secret_text in Production + Preview — Track P records the API set at 10:27 EST). **Turnstile DONE 2026-11-27 (Track R): widget "ArchiveCheck — deletedproof" created via API (invisible, site key 0x4AAAAAAGV8UGE-2rGL9e1L), TURNSTILE_SECRET_KEY + TURNSTILE_SITE_KEY set both envs (verified by independent read-back), config.js wired (site key + enabled: true).** Still to close: apply migration 0002, bot sign-up protection toggle, test accounts (docs/clerk-auth.md §6 step 8), production Clerk instance later. FLAG: app is named "Socialz", not "ArchiveCheck" — sign-in UI will show that name; rename in the Clerk Dashboard if the brand should match. |
| 8 | Archives: Common Crawl + MemGator + Ghostarchive + YouTube | Ghostarchive + Common Crawl DONE as web sources (Track L 2026-11-27: /api/ghostarchive 12/12 + web 38/38 + E2E 5/5, live probe jack/status/20 → 7 rows; /api/commoncrawl 15/15 + web 39/39 + E2E 5/5, live probe example.com → 50 rows, CC-MAIN-2026-47). Arquivo.pt web source DONE (Track I). **MemGator: DOWN 07:55 UTC (VM restart wiped /etc units) — RECOVERED 2026-11-27 10:26 EST by Track M (reinstall + stack restart, all five up, public URL 200, TimeMap 80 mementos for jack/status/20). Third recovery this window — the pattern is VM restarts wiping /etc; the 15-min healthcheck timer is back. Known weakness: timer-run relay restarts defer without proxy creds (see healthcheck.log 07:12–07:43).** **YouTube PARKED by John 2026-11-26 22:00 EST** (key stays valid) | Push + live checks (/api/ghostarchive, /api/commoncrawl, /api/arquivo, MemGator URL). MemGator tunnel-token rotation needs John's explicit call. |
| 10 | SEO: Search Console + Bing + Web Analytics + content | Content DONE-LOCAL (Track G: 10 guides + index, seo_check 12/12, guides E2E 24/24). First weekly SEO report done (next due 2026-12-03) | Web Analytics: dashboard browser task ERRORED/ended 2026-11-27 05:15 UTC with no token (sign-in card never completed) — needs a fresh browser task when John is ready to sign in. Search Console + Bing + Product Hunt/Show HN: human steps. |
| 14 | Weekly SEO/analytics report | First report DONE (docs/seo-report-2026-11-26.md) | Recurring: next due 2026-12-03; needs live analytics once Web Analytics is on. |
| 15 | Evidence-report usage counting | Local-first DONE (Track A) + server endpoint DONE (Track F) + dashboard wiring DONE (Track L 2026-11-27: dashboard-server.js, GET /api/evidence-usage with local fallback, node 26/26 + E2E 5/5) | Apply migration 0003 (needs John's approval tap); push + live check. |

## Open — filed by Track S (2026-11-27, live #23–#31) + Track R (#32) + dashboard (#33)

Filed via the connector `issue_write` (verified by a live `list_issues`
re-check: 30 open, 1 closed). Drafts + filing record:
`docs/track-s-new-issues.md`.

| # | Issue | State |
|---|---|---|
| 23 | Stripe webhook — live buyers pay, get no key | **BUILT LOCALLY 2026-11-27 (Track T)** — `functions/api/stripe-webhook.js` (286 lines) + `_lib/stripe-signature.js` + `_lib/stripe-tier.js` + shared `_lib/licence-email.js`; Node suite 13/13 + Python cross-check 2/2; migration 0005; docs/stripe-webhook.md. Needs #27 private key + `STRIPE_WEBHOOK_SECRET` (+ sandbox) + apply 0004/0005 + push + sandbox proof (docs/stripe-webhook.md §6). No live payments at volume until proven. |
| 24 | `--limit` help reword (Track R N1) | **FIXED by Track R 2026-11-27** — help text now "Max CDX results per URL pattern" (archive/diff/batch); verified live in the CLI (free `--limit 2` → 4 captures across the two X patterns, no cap bypass). Needs the push + live check to close. |
| 25 | Dev-server routes licence-check + packs-upload (Track R B2) | **FIXED by Track R 2026-11-27** — dev-server.mjs routes /api/licence-check + /api/packs-upload (callFunction helper, 296 lines) + /api/stripe-webhook (Track T follow-up; real header-forwarding bug found + fixed — Stripe-Signature now forwarded). Probed on port 8919: GET 405, no secret 503, bad sig 400, good sig → honest 500 no-D1. Needs the push to close. |
| 26 | CLI diff tier gate (Track R B1) | **FIXED by Track R 2026-11-27** — CLI diff now refuses free with "Deleted diff needs the Starter plan or higher" before any fetch (mirrors the web gate); local export comparison deliberately NOT gated. Tests 8/8 in tests/test_diff.py. Needs the push + live check to close. |
| 27 | Licence private-key storage route | BLOCKED-JOHN (connector set vs Drive + Mac wrangler). Unblocks #4, $1 sandbox tests, #23. |
| 28 | Stripe sales-tax decision | BLOCKED-JOHN. Gates live payments at volume. |
| 29 | sales@example.com real address | **DECIDED 2026-11-27 18:00 EST (John): NO to his Gmail — use Resend. Contact/order email is sales@deletedproof.northforgelabs.dev**, wired in web/config.js (email-checkout mailto links) + web/trust.html (abuse-report line); zero sales@example.com left in web/. Licence sender stays licences@ (RESEND_FROM, already set). Inbound plan: Cloudflare Email Routing forwards sales@ to his Gmail (unpublished). Still needs John: Resend account + Sending-access API key + domain verification (SPF/DKIM/DMARC per docs/email-setup.md §4) + Email Routing setup. Ships in the post-merge batch. |
| 30 | clumsysmurf34 invite acceptance | BLOCKED-JOHN — invite SENT ~10:45 EST, pending. Accept + set password; unblocks Web Analytics (or re-auth with account-settings.write scope). Muse-email plan tried-and-blocked (closed). |
| 31 | MemGator health-check timer after 2nd reboot | Reinstall approvals timed out twice. Reinstall units (sudo, fresh proxy creds); verify public URL 200. |
| 32 | Text-fetch credits ledger — top-up purchases are unfulfilled (manual only) | **FILED by Track R 2026-11-27** (issue #32). Track T's webhook deliberately ignores top-ups (no key, no row, no email); no credits ledger exists anywhere. Acceptance: top-up credits 500 text-fetch credits to the buyer's licence/account, balance visible on the dashboard, text-fetch draws it down; idempotent; refunds debit back. Depends on #23 + #4. Do not sell top-ups at volume until it lands. **BUILT 2026-11-27 (John's call 18:00 EST) — local only, ships post-merge. Design doc: docs/credits-ledger.md. Balance in Clerk public_metadata.credits_balance (display) + D1 append-only credit_ledger (migration 0008, authority; D1 wins on drift, balance endpoint repairs metadata). Webhook credits top-ups (Clerk user id or purchase email, idempotent on session id); charge.refunded reverses min(500, balance). CLI --fetch-credits on archive/diff/find/batch (1 credit per text recovered past the included cap; best-effort, never breaks a run). Dashboard display web/credits-ui.js (NOT wired into dashboard.html yet — layout-redesign agent handoff: add the script after auth.js). Tests: 25 server + 10 web + 23 pytest, all green locally. Live proof needs migration 0008 applied + webhook endpoint + sandbox $15 top-up (see credits-ledger.md §8). Follow-ons: web Fetch-text action, credits receipt email, #33 grant amounts.** |
| 33 | Customer dashboard + billing management — licence tied to the Clerk account | **FILED 2026-11-27** (issue #33, John's ask 12:51 EST). Dashboard exists (tier/usage/paste-key/test-only billing portal/link-a-key) and the linked tier already auto-applies on sign-in AFTER the first link (GET /api/link-licence). Missing: zero-paste linking after purchase (checkout captures Clerk user id → webhooks write users.clerk_user_id at mint), account-first dashboard rework (key hidden from the website entirely — CLI credential only), billing LIVE (lift sk_live refusal, #3), Clerk metadata mirror (display only), stale Paddle copy fix. **Clarified 2026-11-27 (John 12:58 EST): the key is the receipt for a one-time purchase + the CLI credential — website customers never see or paste it.** **DECIDED 2026-11-27 13:24 EST (John): full subscription via Stripe is the main model, PLUS one-time packs as well (both offered).** Plan in #33 (comment) + docs/pricing-features.md §6: Starter $9/mo, Pro $19/mo, Studio $49/mo, annual 2 months free, Bundle one-time-only; portal flips sub cancel/plan-change ON; webhook gains sub events; migration 0006; lapse = tier to end of paid period, 7-day grace. **Open decision: one-time packs vs Stripe subscriptions — DECIDED (above).** Next-round build after the push lands. Depends on #23, #4, #6, #3, #32. |

## Open — blocked on John (no buildable work until he decides)

| # | Issue | What is ready | What John must do |
|---|---|---|---|
| 1 | Lock final name + rename everywhere | Rename dry-run DONE (scripts/rename-dry-run.py, read-only, verified; docs/rename-runbook.md). **Fresh counts 2026-11-27 ~10:30 EST (Track M): 247 files scanned, 181 with hits — wayback-social 298, wayback_social 144, deletedproof 418, ClumsySmurf1337/wayback-social 9, WAYBACK_* globals 40, env var 12, DP1/DP2 308, D1 34, DeletedProof 86 (KEEPS its name), canonical host 77 (already the target).** **Canonical decision MADE 2026-11-27 10:10 EST: option (b), retarget to deletedproof.northforgelabs.dev — no domain purchase needed first.** | Decide: licence prefix (DP1/DP2 vs AC1/AC2 — issued keys must keep verifying), Python import name, Pages project rename, GitHub org. |
| 2 | Buy production domain + GitHub org + PyPI + USPTO | **DEFERRED by the (b) decision, 2026-11-27: archivecheck.com NOT bought; the umbrella name is still NOT formally locked.** archivecheck.com appeared available (re-checked 2026-11-26 ~21:54 UTC; re-confirm at purchase). Naming v2 doc complete. | When John locks the umbrella name: buy archivecheck.com (+.app/.io); register GitHub org + reserve PyPI; USPTO/EUIPO clearance + counsel on IA terms. |
| 11 | Install Muse GitHub App on repo | Direct link known (github.com/apps/meta-muse-ai/installations/new) | Install the app (John sees no popup; needs his click). Until then pushes go via browser web-upload. |

## The gate that holds everything

**Canonical decision — DECIDED (b), 2026-11-27 10:10 EST (John, main chat).
Deploy authorized.** Canonicals retargeted to
deletedproof.northforgelabs.dev and applied 2026-11-27 (see
docs/canonical-decision.md, "Application notes"). archivecheck.com NOT
bought; umbrella name still NOT formally locked (issue #2, deferred).

**Stripe LIVE checkout — Track N COMPLETE 2026-11-27 (John, main chat).**
Live products/prices/Payment Links + live portal config in
acct_1TqN1vGW6yc5Tf5G, no real-money purchases, tax replicated from the
test recipe (none) and flagged to John (#28). Follow-ups: Stripe webhook
#23, live-secret decision, sales-tax answer #28. No domain purchase
without his explicit purchase go-ahead (unchanged).

**Deploy flow — LOCKED 2026-11-27 10:35 EST (John): develop → preview/dev
deploys ONLY; main → production; other branches → no deploys**
(preview_deployment_setting custom, includes [develop];
production_branch main; production_deployments_enabled true; source
github ClumsySmurf1337/wayback-social). The batch push goes to develop
first, then PR merge develop → main. `develop` branch CREATED
2026-11-27 (refs/heads/develop at 942f6b0). End-to-end flow verification
(push → preview deploy; merge → production deploy) is PENDING the
batched push. Known-good deployment: b522080d (production, main,
942f6b0, success, 2026-11-26 19:27 UTC) — rollback target per
docs/deploy-prep.md §6.

## Post-merge validation — 2026-11-27 18:48 EST (PR #35 merged 18:15 EST)

Live site confirmed serving the new build (fresh browser load 18:19 EST + all tracks' fetches 18:41–18:47 EST). **Rollback: DO NOT ROLL BACK** — no failure meets the bar (known-good prod b522080d). Full consolidated report lives in the side-chat handoff; headlines:

- **§4 GREEN:** all 6 domains on the new build (HTTP 200, CLI-bleed 0); /api/live-check live verdicts work; SEO live 122/122; per-subdomain index titles + canonicals correct.
- **PARTIAL FAIL — dashboard SSR title (all subdomains):** every dashboard served `<title>Dashboard — ArchiveCheck</title>`. Root cause: `functions/_middleware.js` HTML_PATHS covered `/dashboard.html` only, but Pages 308-redirects to `/dashboard`. **FIXED locally 2026-11-27 ~19:00 EST** (clean URLs added: /dashboard, /pricing, /research; middleware tests 845/845). Ships in the post-merge batch.
- **PRODUCTION-HOST RULE VIOLATED (headline):** prod `/api/config` returns Clerk null/false (no prod instance), but served `/config.js` ships the dev `pk_test_` key and `runtime-config.js` had no prod-host guard — production sign-ins ran against the dev Clerk instance "Socialz". **FIXED locally ~19:00 EST:** prod-host guard in `web/runtime-config.js` (merge + get take the hostname; endpoint-responded + no key on a prod host → Clerk disabled, `clerkStaticFallbackBlocked: true`) + `web/auth-ui.js` honours the flag (no static fallback when blocked). Sign-in on prod now shows "coming soon" until a prod Clerk instance exists. Tests added (runtime-config + auth-ui guard checks, all pass). Ships in the post-merge batch.
- **Credits-balance route mismatch:** `web/credits-ui.js` calls `/api/credits/balance` but the Function file `functions/api/credits-balance.js` routes to `/api/credits-balance`. **FIXED locally ~19:00 EST:** Function files moved to `functions/api/credits/balance.js` + `credits/spend.js` (nested routes match the documented API + CLI + dev-server); imports fixed in `credits-harness.mjs` + `scripts/dev-server.mjs`. Ships in the post-merge batch (Function not in the deployed build yet).
- **CI #55/#56 FAILED — flaky test, root-caused:** "tampered DP2 key is rejected" fails ~6% of runs (last-two-chars tamper decodes byte-identical when the Ed25519 S-scalar top byte is 0x00). **FIXED locally ~19:00 EST:** tamper mid-signature in `functions/api/packs-upload.test.mjs`; passes 5/5 runs. No production code at fault.
- **Stripe links — UNRESOLVED CONFLICT:** text fetches say 4/5 Payment Links dead (only Pro renders); conflicts with the 17:50 EST live-browser Starter render + Track 5 API 200s. Do NOT present "4 links dead" as fact. Live-browser re-check running (browser task 20f5800c) — resolves #3.
- **#21 live replay UNPROVEN:** all search proxies 403 without a Turnstile token (expected — token only comes from the in-browser widget). Needs the live-browser run (same browser task).
- **MemGator DOWN then RECOVERED:** public URL 530 at 18:47 EST (VM restart wiped /etc units; cloudflared exited 17:37). **Recovered 2026-11-27 ~18:55 EST:** units reinstalled (`sudo ops/memgator/install-systemd.sh`), stack restarted from a session with proxy creds, tunnel registered, public URL 200 + local /about serves the banner. Health-check timer active again.
- **Full E2E --live BLOCKED-ENV:** sandbox Chromium cannot reach live hosts (ERR_TUNNEL_CONNECTION_FAILED); curl works. Needs an external runner or the live browser. Do NOT work around with the local-only Turnstile stub.
- **D1 migrations 0002/0003/0004/0005/0008 NOT applied live** (need John's approval taps). LICENCE_ED25519_PRIVATE_KEY, LICENCE_SECRET, RESEND_API_KEY, STRIPE webhook secrets, R2 secrets — all still NOT set.
- **Layout redesign DONE locally** (see docs/layout-plan-draft.md): pages split (home/pricing/research/trust/guides/dashboard), nav + site.css, auto-search-all (no picker), credits-ui.js wired into dashboard.html, sales@ intact. Verified: pytest 183, node 23 files, middleware 593/593 (pre-fix count), E2E 130 passed (5 search_controls fixed on re-run). Ships in the post-merge batch. Open decisions: pricing default period (monthly vs one-time), top-up button live before the ledger lands, auto-search filings, #27, #28.
- **Credits system DONE locally** (see docs/credits-ledger.md): pytest 183, web node 23 files, functions node 115. Dashboard display dormant until the redesign wires it — DONE by the redesign (dashboard.html loads credits-ui.js). Live $15 top-up test needs John's fresh say-so (cheap-sample auth covers $0.50/$1/$5 only).

**Recommended issue actions (from the validation round — NOT yet filed/commented; do after the live-browser results land):** CLOSE #9, #16, #19 (live-verified). COMMENT #3 (after the Stripe re-check), #6 (preview sign-in green, prod Clerk OFF by design + guard finding), #10, #13/#17/#18/#21/#22/#8 (static parts verified, live-browser pass needed), #15/#23/#5/#4 (routes deployed, fulfilment blocked on secrets + migrations), #20 (index titles done, dashboard title fixed locally), #29 (code done locally, NOT live — served config.js still has the placeholder), #12/#24/#25/#26 (CLI/dev-only, close via CI/CLI track).

## Stripe re-check + Turnstile finding — 2026-11-27 20:45 EST (live browser, Env 2)
- **Stripe links RESOLVED: ALL 5 WORKING.** Real-browser render 20:39–20:45 EST (nothing bought, no Pay clicked): Starter $9 "Starter", Pro $19 "Pro Pack", Studio $49 "Studio", Bundle $59 "All-in Bundle", Top-up $15 "Text-fetch top-up (500 credits)" — all real checkouts for NORTHFORGE LABS LLC (email field + blue Pay button, Card/Cash App Pay/Klarna/Bank + Apple Pay/Link/Amazon Pay on most). The text-reader report of 4/5 dead was WRONG. #3 comment can now say the links are live-verified; the webhook gap (#23) still stands (a payment can't mint a licence yet).
- **Free search BLOCKED by invisible Turnstile (P0, undetermined cause):** signed-out search (juliawalterz, X, 20200101–20231231, All archives) fails instantly and deterministically in the cloud browser — "Bot check didn't complete (Turnstile challenge error) — no search was run. Try again." No visible widget, no challenge to solve; 5 attempts (reloads, 30s wait, demo search) all failed identically on app. AND apex. Nonsense-handle failure UI untestable (blocked at Turnstile first). Site-side config reads clean (real site key 0x4AAAAAAGV8UGE-2rGL9e1L enabled in config.js; CSP allows challenges.cloudflare.com in script/connect/frame-src) — points at the cloud browser's network being rejected, consistent with the VM's Chromium also failing to reach challenges.cloudflare.com (EPROTO). Env 1 retry running to test whether it's environment-specific. Decisive test: a real user's browser (John's) — if it fails there too, it's a site-side Turnstile problem and free search is broken for everyone.
- **Deleted diff gate works:** panel opens ungated, "Run deleted diff" shows the honest Starter-gate dialog with prices + Close. No run.
- **Sign-in on prod opens the "Socialz" modal** ("Development mode" in orange) — confirms prod currently serves the dev Clerk instance; the prod-host guard fix (post-merge batch) changes this to "coming soon" until a prod instance exists.
- **Apex pricing matches the live links:** Starter $19→$9, Pro $29→$19, Studio $99→$49, Bundle $147→$59, all one-time; free tier 25/search, 3 networks/broad search, CSV export.

## Turnstile retry — 2026-11-27 22:14–22:23 EST (live browser, Env 1)
- **Same failure, 8 more attempts (16 total across both envs + both hosts).** Footer badge "Verifying..." ~30s, then "Bot check didn't complete (Turnstile challenge error) — no search was run." No visible widget/challenge ever, demo search fails the same way, native pointer input fails the same way. #21 live replay still UNPROVEN.
- **New diagnostic (points site-side): the Turnstile script loads fine** — challenges.cloudflare.com/turnstile/v0/api.js returns real Turnstile JS in a new tab, so the CDN is reachable from the cloud browser. Identical deterministic failure in two environments + a reachable CDN points to a site-side Turnstile problem (e.g. sitekey/domain config), not a network/browser rejection — sitekey could not be verified from the page.
- **Prime suspects:** (1) the widget "ArchiveCheck — deletedproof" was created with domains deletedproof.northforgelabs.dev + deletedproof.pages.dev ONLY — the branded subdomains (app./verify./osint./legal.) are NOT in that list, so tokens issued on those hosts may be refused (explains app., not apex); (2) a mismatched TURNSTILE_SECRET_KEY in the Pages env vars would fail siteverify on EVERY host identically (matches the observed both-hosts failure). Check via the Cloudflare API (list widget domains) or the dashboard; the secret itself can't be read back — if suspected, regenerate + reset the env var.
- **Decisive test:** John's own (non-automation) browser. If the search works there, it's automation detection and real users are fine (validation just can't run from the cloud). If it fails there too, free search is broken for everyone — P0, fix = Turnstile widget config (add the subdomains to the widget's domain list + verify/reset the secret).

## Bot check OFF + widget domains fixed — 2026-12-11 (John approved)
- John approved disabling the bot check for now + keep building (2026-12-11 ~03:57 EST), and authorised Cloudflare settings work / turning bot checks on and off.
- **Root cause found:** the Turnstile widget "ArchiveCheck — deletedproof" (sitekey 0x4AAAAAAGV8UGE-2rGL9e1L, invisible) only allowed `deletedproof.northforgelabs.dev` + `deletedproof.pages.dev` — the branded subdomains were never in the list. **Fixed via Cloudflare API 2026-12-11:** domains now apex + app./verify./osint./legal. + pages.dev + develop.deletedproof.pages.dev. Secret pairing still unproven (can't read the secret back).
- **Kill-switch built (reversible, secret preserved):** `TURNSTILE_DISABLED=1` plain_text env var set in BOTH Pages environments (verified read-back; D1/R2 bindings intact). Code: `functions/_lib/turnstile.js` + inline copies in ghostarchive/commoncrawl skip verification when set; `functions/api/config.js` reports no site key; `web/config.js` TURNSTILE enabled:false. Re-enable = remove env var + enabled:true, then live-test search (widget domains now cover all hosts; if it still fails, the secret doesn't pair — regenerate).
- Env vars take effect on next deploy; the post-merge batch push carries the code. Local green before push: pytest 183 passed/1 skipped, all node web+functions tests pass.
- Trade-off accepted by John: free search runs unprotected (bot traffic vs proxy budget) until re-enabled.

## Round A progress — 2026-12-11 ~05:10 EST
- D1 migrations 0002/0003/0004/0005/0008 APPLIED live + verified (schema read-back).
- Stripe reconnected (sign-in had expired). Sandbox catalog completed: Starter/Studio/Bundle/Top-up products+prices+payment links created in sandbox acct_1TqN24GnFHTsoY17, metadata mirroring live ({pricing:launch, product:archivecheck, tier}). Test links: starter test_00w4gz5YB0dZ9qA1SU9Ve01, studio test_28EcN54Ux5yj6eo2WY9Ve02, bundle test_3cI6oHfzb3qb0U42WY9Ve03, topup test_cNidR93QtgcX9qA2WY9Ve04 (pro test_7sYeVdev7e4PgT21SU9Ve00 pre-existing).
- LICENCE_ED25519_PRIVATE_KEY: assistant cannot set it from the VM (refused). Plan: John generates fresh keypair (zero keys minted, rotation free), pastes private key into Pages env (both envs), sends public key for API set; old .licence-keygen.txt shredded after. Verified old private matches current Pages public key.
- WAF rate-limit rule (30 req/10s/IP on /api/*, deletedproof hosts): creation pending John's approval card; free plan period=10 only.
- E2E full suite: 135 passed, 1 skipped. Batch push: web+functions committed to develop; tests/docs/guides uploading.

## Preview validation — 2026-12-11 ~05:43 EST
- CI #82 on develop 21562de: SUCCESS.
- Preview homepage/dashboard/sign-in modal OK (dev Clerk "Sign in to Socialz"). No CLI text.
- Free search RUNS signed-out (bot check off works): juliawalterz X 2020-2023 completed all 5 source steps, 0 captures, "2 archive requests didn't answer" (CDX flake). Rows-render proof pending jack retest.
- BUG FOUND: /pricing + /research ERR_TOO_MANY_REDIRECTS on preview. Cause: web/_redirects /pricing -> /pricing.html 302 vs Pages clean-URL 308 /pricing.html -> /pricing. Fix: rules removed locally 2026-12-11, upload + revalidate in flight. Merge to main held until green.
- Subscriptions backend BUILT locally 2026-12-11 (migration 0006, webhook sub/invoice/dispute events, effectiveTier+grace, monthly credits grant, pricing.yaml v1.4 + sync; 18 new tests). Sandbox recurring catalog created: 6 prices+links (starter/pro/studio x month/year $9/$90/$19/$190/$49/$490, metadata tier+billing_period, subscription_data metadata). Decisions flagged for John: annual credits 12x upfront; sub buyers get no licence key (CLI access question); dispute doesn't claw back granted credits.
- Suspension BUILT locally 2026-12-11 (migration 0009, admin endpoint ADMIN_SECRET-gated 503-until-set, enforcement 403 on licence-check/link/evidence/packs/credits, Clerk ban best-effort, audit log; 13 tests). John must set ADMIN_SECRET.
- Enforcement BUILT 2026-12-11: server tier caps/clamps, keyword Pro+ gate, live-check Starter+ gate, D1 rate limits (migration 0010), CORS own-hosts, CDX timeout. Web sends x-licence-key + Clerk Bearer; 403/429 upgrade prompts.
- Trial/passes BUILT 2026-12-11 (#34): migration 0007, /api/trial, webhook pass branch, pricing strip; sandbox pass links created + wired (test host only). Evidence account path (pass/sub consume, idempotent) + dashboard pass display + auth pass tier BUILT. Refunded intro pass still counts used (John call to change).
- Fix: subscription checkout no longer writes sub tier into users.tier (lapsed sub kept caps). Search status-line copy fixed (showing-first-N, partial-failure wording).
- Pending John tap: migrations 0006/0009/0010 (+0007 now) apply + STRIPE_PRICE_IDS/APP_URL env. E2E running.
- Batch 2 PUSHED to develop 2026-12-11 (75 files, head d3148ad). CI #95 queued at push; preview validation running.
- Migrations 0006/0007/0009/0010 + env + WAF: approval card expired untapped 3x (15-min expiry). Re-issue when John is active; code tolerates missing tables meanwhile (trial POST/admin 503 honestly, rate limiting inert, sub/pass grants 500-retry).
- MERGED PR #36 develop->main 2026-12-11 07:43 EST, merge 980c64d. Prod validated: apex/app/verify brands+titles, free search 67 found/20 shown rows live (closes #21 evidence), pricing monthly $9/$19/$49 sub buttons disabled coming-soon on prod, pass buttons coming-soon, trial button enabled (POST 503 until 0007 applied + Clerk prod), sign-in coming-soon guard working (no dev Socialz on prod). CI main #97 py3.10 failed — investigating (develop CI #95 green, PR checks 9 green; suspect flake).
- Rollback target now: 980c64d (pre-merge main was 2317213 merge of PR #35).
- Tamper flake root cause: test used lastIndexOf("-") but base64url sigs contain "-"; dash near end put tamper in padding bits. Fixed segment parse, PR #37 merged 10fc503, CI #100 main green. Rollback target: 10fc503.
- Cloudflare APPLIED 2026-12-11 ~10:43 EST (John approved): migrations 0006/0007/0009/0010 live in D1 (subscriptions, passes, rate_limit_buckets, admin_audit_log tables + users.status/suspended cols verified), STRIPE_PRICE_IDS + APP_URL env both Pages envs, WAF rate-limit ruleset ecf569b7 (30 req/10s/IP /api/*, mitigation_timeout 10 — free plan rejects 60). Env effective next deploy.
- Issues #21/#19/#16/#17/#9 closed with live evidence 2026-12-11.
- LIVE SWITCH prep 2026-12-11 (John: full Stripe admin, test then live): sandbox webhook we_1UlW3xGnFHTsoY1749UHYLk5 -> preview, secret in Preview env; live webhook we_1UlW46GW6yc5Tf5G4ozeqpjw -> apex, secret in Production env. ADMIN_SECRET generated+set both envs (local .admin-secret.txt chmod600 gitignored). LICENCE_ED25519_PRIVATE_KEY set both envs from keygen file. Live catalog: sub prices starter/pro/studio x month/year + pass products/prices + 9 payment links created; config.js live placeholders filled; STRIPE_PRICE_IDS updated with live subs; live portal config cancel-at-period-end + plan-change ON, STRIPE_PORTAL_CONFIGURATION + LIVE_OK=1 production. STRIPE_SECRET_KEY still unset (API cannot create keys; portal + webhook fallbacks need John copy from dashboard). Resend still unset (email_sent:false path).
- Clerk PROD instance created 2026-12-11 (Socialz, ins_3NKn7Pr9FHSHboLuOd0kBKxvCuT, domain northforgelabs.dev, pk_live_Y2xlcmsubm9ydGhmb3JnZWxhYnMuZGV2JA). DNS records added via Cloudflare API (clerk/accounts/clkmail/clk._domainkey/clk2._domainkey CNAMEs + _dmarc TXT, unproxied). Prod CLERK_PUBLISHABLE_KEY not set yet — pair with prod CLERK_SECRET_KEY (John paste from Clerk dashboard; secret never in chat). Google sign-in needs custom OAuth creds in prod.
- Publishable keys copied meterlane-web -> migratelane-web/sessiontrim/deletedproof (Clerk+Stripe, prod live/preview test). Secret keys are write-only in Cloudflare, cannot copy between projects via API; STRIPE_SECRET_KEY/RESEND_API_KEY still need John paste into deletedproof (+ others if wanted).
- Free tier tightened 2026-12-11 (John: limit competitors): archive 25->10, find_networks 3->2, batch 3->1, fetch_text 5->2. pricing.yaml synced, tier.js/licence.js/credits.js + tests updated, pytest 183 green.
- Dropdown: plain network names + All networks option (broad, tier-capped slim preview free / all 14 Pro). Source names being removed from public UI (John: present as our own index).
- 2026-12-11 secret-wipe incident: Pages PATCH with type-only secret_text vars emptied ALL secret values both envs (admin, licence priv, webhook, Clerk dev+prod, Turnstile). Restored+rotated: new ADMIN_SECRET, new licence Ed25519 keypair (public env updated; no paid keys minted yet), new Stripe webhook endpoints v4 sandbox we_1UlX4yGnFHTsoY17bW3kv7bW + live we_1UlX50GW6yc5Tf5G08kAVDyn (disable v1-v3). Still empty: CLERK_SECRET_KEY both envs (John re-paste prod; dev from Clerk dashboard), TURNSTILE_SECRET_KEY (regenerate at re-enable). RULE: never PATCH deployment_configs without secret values in hand.
