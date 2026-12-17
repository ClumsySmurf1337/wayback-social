# GitHub issue payloads — ArchiveCheck gap logs 2026-12-15

Repo: `ClumsySmurf1337/wayback-social`. Sources: `docs/feature-gap-audit-2026-12-15.md`, `docs/e2e-gap-2026-12-15b.md`, `docs/prod-gates-marketing-readiness-2026-12-15.md`, `docs/issue-tracker.md` + `docs/issues.md` (task said `issue-tracker/issues.md` — that path does not exist; both actual files are stale Nov 27, used only for known-issue context). Deduped against LIVE GitHub open list 2026-12-15: 33 open (#1-#92 sparse), incl. bodies of #92/#91/#87/#34/#10/#5/#6.

Counts: sev3 payloads=4, sev2 payloads=18, total new=22. Excluded as duplicates/fixed: see dedup table. Labels: proposed labels below; repo currently shows only `bug`/`enhancement` in use — create sev/gate labels first or file with bug/enhancement only and keep [sevN] in title.

## Dedup / do-not-file

- **feature-gap §2.2 cloud packs / prod-gate 5 top-up+seats (sev3)** → #91 cloud pack upload UI (exact); replay/seats have no exact issue -> folded into sev3 live-proof payload, not 3 new rebuild issues (local-fixed)
- **feature-gap §3.1 JSONL/HTML exports (sev2)** → FIXED locally e2e-gap b (exports-ui, 21 checks) — no issue; preview click-proof folded into browser-proof payload
- **feature-gap §3.8 / prod-gate 7 partial refund (sev2)** → #92 Tiers: refund policy gaps — body explicitly includes partial refund revokes fully. UPDATE #92, do not file new
- **feature-gap §3.16 guides/SEO drift + sitemap (sev2)** → #87 guides refresh + #10/#14 SEO consoles/reports — UPDATE those; sitemap lastmod sev1 rides next deploy
- **prod-gate 2 $0.50 card proof (sev3)** → #34 trial + $0.50 live-check + prod user test — UPDATE #34 after Stripe-key payload unblocks
- **prod-gate 10 SEO consoles (sev2)** → #10 + #14 exact — no new
- **prod-gate 11 sales tax** → #28 exact — no new (not sev2/3 in gates doc)
- **prod-gate 6 Studio sub seats (sev2 there, sev3 in feature-gap)** → local-fixed; live proof in sev3 batch payload — no duplicate
- **§3.15 cloud-pack delete/retention** → #5 R2/retention stale/partial, #91 upload — new payload scoped to delete/lifecycle only, cross-ref both
- **Clerk webhook / broad benchmark** → #6/#8 stale broad scopes, not these proofs — new narrow payloads cross-ref

## Issue-ready payloads

### 1. [sev3][gate] Stored Stripe secret key returns 401 — re-paste + prove 200

- Labels: `bug,gate,sev3`
- Source: prod-gates gate 1

**Body:**

Severity: sev3. Source: prod-gates gate 1 (docs in repo, 2026-12-15 gap logs).

Stored STRIPE_SECRET_KEY reported invalid 2026-12-14; $0 Sample proof used a connector-created session and did NOT prove the stored key. Server checkout/portal/proof sessions depend on it. Presence in Pages env != validity.

Fix / acceptance: John re-pastes valid live key into Pages production STRIPE_SECRET_KEY (write-only, never chat); then read-only server call proves 200 not 401. Blocks $0.50 card proof (#34) and marketing.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 2. [sev3][gate] Browser proof: sign-out→sign-in + search past bot check, all 5 hosts

- Labels: `bug,gate,sev3,e2e`
- Source: prod-gates gate 3; live-verify-2026-12-15b

**Body:**

Severity: sev3. Source: prod-gates gate 3; live-verify-2026-12-15b (docs in repo, 2026-12-15 gap logs).

Not proven; no live-browser evidence. Signed-in/admin, auth cycle, Turnstile search, snapshot viewer, og:image, mobile targets all UNPROVEN (local != preview != signed-in).

Fix / acceptance: One visible browser, tabs not windows, fresh profile: 5 hosts signed-out shell/no login flash; prod sign-up->dashboard, sign-out, sign-in (email+Google); preview same; free search past Turnstile all hosts (dated, deleted highlighted, didn't-answer != 0, own /api/snapshot, no upstream named); signed-in skips Turnstile; admin no caps; og png; 390px+desktop 44px. Record PASS/FAIL/UNPROVEN per item.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 3. [sev3][gate] UI acceptance — John accepts/rejects v5 UI before marketing assets

- Labels: `gate,sev3,ui,decision`
- Source: prod-gates gate 4; e2e-gap-2026-12-15b

**Body:**

Severity: sev3. Source: prod-gates gate 4; e2e-gap-2026-12-15b (docs in repo, 2026-12-15 gap logs).

Mockups v1-v3 rejected; v5 local fixes verified locally only, preview/signed-in unproven; John has not accepted UI/copy. Marketing screenshots/Product Hunt assets must not use unaccepted UI.

Fix / acceptance: John explicit accept or list of changes on preview (not local). Close only on his word; builder/verifier cannot self-accept.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 4. [sev3][verify] Live-proof sev3 batch: replay-text/credits, cloud packs, Studio seats (local-fixed only)

- Labels: `bug,sev3,e2e`
- Source: feature-gap §2.1-2.3; sev3-fixes; VERIFY-LOCAL; e2e-gap b

**Body:**

Severity: sev3. Source: feature-gap §2.1-2.3; sev3-fixes; VERIFY-LOCAL; e2e-gap b (docs in repo, 2026-12-15 gap logs).

§2.1 replay-text+credits spend, §2.2 cloud-pack save, §2.3 Studio sub seats built + locally signed (sev3=0 local), but push/preview/signed-in UNPROVEN. Cloud-pack upload already tracked in #91 — this issue is the live proof for all three, not a rebuild.

Fix / acceptance: Push develop (one asset letter), preview-verify per tier (free/starter/pro/studio-sub/studio-pack/pass/admin): fetch text spends cap then credits, no-text-no-charge; save-to-cloud + list/download + quota; seat invite/claim/revoke. Then prod. Close #91 with that evidence.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 5. [sev2] Batch + deleted diff are single-source vs 'same archive search' copy

- Labels: `bug,sev2,search`
- Source: feature-gap §3.2; e2e-gap b #2

**Body:**

Severity: sev2. Source: feature-gap §3.2; e2e-gap b #2 (docs in repo, 2026-12-15 gap logs).

Batch (web/batch.js checkTarget) and diff (web/diff.js) use Wayback patterns only; other sources omitted silently, incl. evidence packs built from them. Product model is all-sources x 14.

Fix / acceptance: Route both through console source steps, or label honestly in UI+copy. Acceptance: batch/diff results show per-source answered/didn't-answer, or copy no longer claims same search.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 6. [sev2] Broad search: fallbacks conditional, cap is per-network, export = 3 samples/network

- Labels: `bug,sev2,search,copy`
- Source: feature-gap §3.3; e2e-gap b #3

**Body:**

Severity: sev2. Source: feature-gap §3.3; e2e-gap b #3 (docs in repo, 2026-12-15 gap logs).

Fallback sources run only if count<limit (web/modes.js); 'captures per search' is per network in broad; newest 3 samples/network shown and broad export is only those samples.

Fix / acceptance: Run all sources unconditionally, or align copy: 'up to N per network, newest 3 shown, export = samples'. Acceptance: copy and behaviour match; didn't-answer never shown as 0.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 7. [sev2] Keyword search: one source, any-URL, date filter after maxItems reads as 0

- Labels: `bug,sev2,search`
- Source: feature-gap §3.4; e2e-gap b #4

**Body:**

Severity: sev2. Source: feature-gap §3.4; e2e-gap b #4 (docs in repo, 2026-12-15 gap logs).

Keyword is one full-text source, not restricted to 14 networks, handle filter is URL substring, date range applied after maxItems so in-range matches beyond first page appear as zero.

Fix / acceptance: Fix upstream date params/pagination or widen fetch then filter; qualify copy. Acceptance: in-range keyword matches beyond first page are found; scope stated honestly.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 8. [sev2] Date range leaks: live rows ignore from/to; free clamp silent

- Labels: `bug,sev2,search`
- Source: feature-gap §3.5; e2e-gap b #5

**Body:**

Severity: sev2. Source: feature-gap §3.5; e2e-gap b #5 (docs in repo, 2026-12-15 gap logs).

Live rows ignore date range (2020 range can show today's posts, single+broad); free 2-year clamp silent; 'to' before floor yields confusing empty.

Fix / acceptance: Filter live rows by range; surface clamped range in status line. Acceptance: no out-of-range rows; clamped range visible.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 9. [sev2] Deleted tab/highlight never populates from main search

- Labels: `bug,sev2,search,ui`
- Source: feature-gap §3.6; e2e-gap b #6

**Body:**

Severity: sev2. Source: feature-gap §3.6; e2e-gap b #6 (docs in repo, 2026-12-15 gap logs).

Main search never live-checks, so Deleted tab/highlight empty (Deleted 0) until diff, even for paid tiers.

Fix / acceptance: Live-check top-N unique posts for Starter+ in main search, or label tab 'run deleted diff to check'. Acceptance: paid user sees real verdicts or honest label; unknown != deleted.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 10. [sev2] Evidence-pack allowance bypassable via localStorage on one-time/account Studio paths

- Labels: `bug,sev2,billing`
- Source: feature-gap §3.7; e2e-gap b #7

**Body:**

Severity: sev2. Source: feature-gap §3.7; e2e-gap b #7 (docs in repo, 2026-12-15 gap logs).

One-time Studio counted in localStorage (clear/new device resets '10 total'); account-first without key local-only; Studio sub with stored key stacks local+server allowances.

Fix / acceptance: Route all pack builds through POST /api/evidence-usage when signed in/key present. Acceptance: clearing storage does not reset allowance; no stacking; tests per path.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 11. [sev2] pricing.yaml is not single source of truth — passes/cloud/credits/seats/support drift

- Labels: `bug,sev2,pricing,docs`
- Source: feature-gap §3.9; e2e-gap b #9

**Body:**

Severity: sev2. Source: feature-gap §3.9; e2e-gap b #9 (docs in repo, 2026-12-15 gap logs).

Header claims SSOT + 'No trial at launch'; trial/passes, cloud packs, monthly credits, date gate, seats, support absent from yaml; pricing-ui.js sub cards hand-written and already drift.

Fix / acceptance: Move definitions into yaml + sync, or downgrade header claim + add drift test. Acceptance: one source, drift test fails on mismatch.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 12. [sev2] Launch-pricing end condition (90 days / 500 buyers) unenforced

- Labels: `bug,sev2,pricing,copy`
- Source: feature-gap §3.10; e2e-gap b #10

**Body:**

Severity: sev2. Source: feature-gap §3.10; e2e-gap b #10 (docs in repo, 2026-12-15 gap logs).

Copy only: no buyer counter, no launch date, no regular-price checkout links/switch. Claim will silently become false.

Fix / acceptance: Add counter+date+switch runbook, or soften to 'launch pricing, regular prices shown'. Acceptance: end condition enforced or copy cannot go false.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 13. [sev2] Support/commercial claims undefined: priority 48h, Community, commercial licence

- Labels: `bug,sev2,copy,legal`
- Source: feature-gap §3.11; e2e-gap b #11

**Body:**

Severity: sev2. Source: feature-gap §3.11; e2e-gap b #11 (docs in repo, 2026-12-15 gap logs).

One sales inbox for all tiers, no SLA tracking, no community exists, no commercial licence text in terms.

Fix / acceptance: Publish terms clause + support reality, or soften chart. Acceptance: every chart claim has a mechanism/text behind it.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 14. [sev2] Admin ops gaps: API-only, no credit/pass/refund actions, suspension keeps billing

- Labels: `enhancement,sev2,admin,billing`
- Source: feature-gap §3.12; e2e-gap b #12

**Body:**

Severity: sev2. Source: feature-gap §3.12; e2e-gap b #12 (docs in repo, 2026-12-15 gap logs).

/api/admin secret-header only, no UI/runbook; no credit adjust/pass revoke/refund lookup/user search; suspension does not cancel/pause Stripe sub — suspended subscriber keeps being billed.

Fix / acceptance: Add runbook + billing action on suspend + missing actions. Acceptance: suspend pauses/cancels billing per policy; ops runbook in repo.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 15. [sev2] Rate limits vs broad fan-out: anon budget burns in ~1-2 broad searches

- Labels: `bug,sev2,search,infra`
- Source: feature-gap §3.13; e2e-gap b #13

**Body:**

Severity: sev2. Source: feature-gap §3.13; e2e-gap b #13 (docs in repo, 2026-12-15 gap logs).

Anon 300 proxy-hits/hr; one broad search ~150-250 hits, second 429s mid-run (partial networks); shared-IP users share budget; fail-open without D1.

Fix / acceptance: Budget per search-session not per proxy hit, or raise anon/free + state limit. Acceptance: a full broad search completes without mid-run 429 for a fresh anon user; limit stated.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 16. [sev2] Snapshot/evidence content claims: CC = index record, Ghost fallback = search page, trust digest wording

- Labels: `bug,sev2,copy,search`
- Source: feature-gap §3.14; e2e-gap b #14

**Body:**

Severity: sev2. Source: feature-gap §3.14; e2e-gap b #14 (docs in repo, 2026-12-15 gap logs).

CC snapshot serves index JSON not post content; Ghost no-id fallback is a search page; trust page implies snapshot digest, manifest digests pack files only.

Fix / acceptance: Label CC rows 'index record', label/fix Ghost fallback, fix trust wording. Acceptance: no surface claims content/digest it does not have.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 17. [sev2] Cloud packs: no delete UI/API, retention lifecycle not in repo, expired packs still listed

- Labels: `bug,sev2,storage,privacy`
- Source: feature-gap §3.15; e2e-gap b #15; related #5 (R2/retention, stale scope)

**Body:**

Severity: sev2. Source: feature-gap §3.15; e2e-gap b #15; related #5 (R2/retention, stale scope) (docs in repo, 2026-12-15 gap logs).

Privacy says deleted sooner on request but no delete endpoint/button (manual, unstated); R2 lifecycle config not in repo; expired packs still listed. Distinct from #91 (upload UI) and #5 (bucket creation).

Fix / acceptance: Add delete endpoint+button; verify lifecycle rules live; hide/expire listed packs. Acceptance: user can delete own pack; retention proven live.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 18. [sev2] Trial once-per-email abuse: unlimited trials via new emails, terms unenforced

- Labels: `bug,sev2,billing,decision`
- Source: feature-gap §3.17; e2e-gap b #17

**Body:**

Severity: sev2. Source: feature-gap §3.17; e2e-gap b #17 (docs in repo, 2026-12-15 gap logs).

Once-per-account = once per email; no card by design; terms 'one account per person' unenforced.

Fix / acceptance: Accept explicitly (cost bounded by Starter caps+rate limits) and record decision, or add friction. Acceptance: decision recorded; terms match enforcement.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 19. [sev2][ui] Accent indigo vs v5 mockup green — John's brand call

- Labels: `enhancement,sev2,ui,decision`
- Source: VERIFY-LOCAL sev2-1; e2e-gap b

**Body:**

Severity: sev2. Source: VERIFY-LOCAL sev2-1; e2e-gap b (docs in repo, 2026-12-15 gap logs).

Local accent #454cd0 indigo, v5 mockup green; shell/panel fixed, brand token parked. Visible v5 delta John accepts or rejects.

Fix / acceptance: John picks green/indigo; apply token everywhere + screenshot proof at 320/390/768/1024/1440. Related generic UI issues #71-#78 do not cover this token decision.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 20. [sev2][copy] 'Hiring screen' preset still offered vs FCRA/honest-limits positioning

- Labels: `bug,sev2,copy,legal`
- Source: VERIFY-LOCAL sev2-2; e2e-gap b

**Body:**

Severity: sev2. Source: VERIFY-LOCAL sev2-2; e2e-gap b (docs in repo, 2026-12-15 gap logs).

web/presets-ui.js:27 still offers hiring preset; pricing blurb fixed but product still markets a hiring use case.

Fix / acceptance: Rename/remove/accept explicitly (John call). Acceptance: preset list consistent with FCRA not-a-consumer-report copy.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 21. [sev2][gate] Clerk webhook live delivery unproven (200, users row, duplicate replay)

- Labels: `bug,sev2,auth,gate`
- Source: prod-gates gate 8

**Body:**

Severity: sev2. Source: prod-gates gate 8 (docs in repo, 2026-12-15 gap logs).

Secrets present prod+preview, endpoint fail-closed/idempotent/tested locally; live delivery not evidenced. Impact bounded (sign-in/checkout unaffected) but do not claim synced until seen. #6 is the stale Phase-2 login issue, not this proof.

Fix / acceptance: Verify in Clerk dashboard Message Attempts: 200, users row created, duplicate replay idempotent, prod+preview.

Local-only evidence never closes this; close with preview/prod proof as stated.

### 22. [sev2][gate] Broad-search re-benchmark on current prod before speed/coverage claims

- Labels: `bug,sev2,search,gate,e2e`
- Source: prod-gates gate 9

**Body:**

Severity: sev2. Source: prod-gates gate 9 (docs in repo, 2026-12-15 gap logs).

Last full run @jack 9/14 in 4m00s pre-fix; fixes shipped since, no re-benchmark. Common Crawl flaky; MemGator VM-tunnel dependency. Pricing timing copy is only safe claim today.

Fix / acceptance: Real-browser re-run, record per-network answered/empty/didn't-answer + time, state Worker-request cost first. Acceptance: dated benchmark in docs; claims match it.

Local-only evidence never closes this; close with preview/prod proof as stated.

## Filing attempt — exact result (2026-12-15)

- Connector: `/opt/hatch/bin/github status` = connected/authenticated.
- Live dedup list: `list_issues` OPEN = 33 issues.
- Filed payload #1 via `call-tool issue_write create` (labels filed: `bug` only, proposed sev/gate labels not created): **SUCCESS, approval approved, issue #108** https://github.com/ClumsySmurf1337/wayback-social/issues/108 (id 7042938136). Issue creation is NOT blocked by the known code-push 403.
- Remaining 21 payloads NOT filed in this pass: each `call-tool` requires fresh approval (first took ~98s incl. approval); filing all = 21 more approval cards. Payloads above are ready to file verbatim once parent/John approves the batch.
- No code push attempted.
