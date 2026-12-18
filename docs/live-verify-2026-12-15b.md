# ArchiveCheck — preview/prod text-fetch verify + live-proof checklist (2026-12-15b)

Track: fetch-only verification (no live browser in this agent).
Fetched 2026-12-16 03:15 UTC (2026-12-15 22:15 EST), every page
"crawled less than a minute ago" per the fetch tool. Builds as
assigned by parent, **not** independently confirmed by this fetch:
preview https://develop.deletedproof.pages.dev = develop `2ed8fb0`;
prod https://deletedproof.northforgelabs.dev (+ app/verify/osint/legal
subdomains) = main `d9b6224`, asset `20261215e`. Local tree asset is
`20261215g` (grep: 151 occurrences in `web/*.html`, no `20261215e`
in `web/`) — local ≠ preview ≠ prod, stated distinctly throughout.

## Verdict (fetch scope only)

**PASS for fetched copy; live proof still owed.** sev4=0, sev3=0
new defects in fetched copy, sev2=1 (proof gap, below), sev1=1.
Carried sev3 live gates (signed-in/admin, sign-out→in, search past
bot check, seats/packs/replay on preview) remain **unproven** —
checklist for the parent live browser is §3. Nothing here signs
signed-in state, search, checkout, or marketing.

## 1. What the fetch proved

### Hosts / brands — PASS, all 6 up
- Preview + prod apex: title "ArchiveCheck — Find deleted posts &
  check any profile in the archive", JSON-LD name ArchiveCheck.
- app. = DeletedProof ("ArchiveCheck console: deleted posts, batch,
  evidence"), verify. = HandleHistory (catfish/dating), osint. =
  PostTrace (OSINT/journalists), legal. = PastProof (lawyers/
  paralegals, "Triage, not court-ready"). Brand propagates past
  home: app pricing title "Pricing — DeletedProof", legal terms
  title "Terms of Service — PastProof".
- No upstream archive source named or linked in any fetched copy
  (find "Wayback" on prod home: no match; copy says "ArchiveCheck
  index"). Terms do name Clerk (auth) and Stripe (payments) —
  transparency copy, not a data-source leak.

### Signed-out shell (fetched portion) — PASS as far as fetch reaches
- Home (preview = prod, identical fetched text): "Search the
  archive", handle/URL/keyword, **All networks — checks all 14
  (Free shows 2 · Starter 7 · Pro/Studio all)**, date range,
  Limit (Free: up to 10), 3-step explainer, account-first copy
  ("lands on your account automatically… No keys to paste. Free
  search needs no account"), links See pricing / My dashboard.
- Dashboard (both envs): "Dashboard — ArchiveCheck / My account /
  Checking your sign-in…" — that is **auth-loading**, not
  signed-out and not signed-in; the fetch cannot resolve it
  (sev1-1). No dashboard tabs/content leaked into fetched text.

### Pricing — PASS on passes/top-up; plan cards JS-only in fetch
- Preview = prod identical: 7-day free trial (no card, lapses to
  Free), $0.50 Sample / $1 Taster / $5 Week Pro passes, Studio
  finite pack (10 reports, batch 200, 25,000 captures, 5 seats),
  cloud-saved packs + monthly text-fetch credits on subscriptions,
  7-day failed-payment grace, timing copy (single 20–120s,
  all-networks a few minutes, 90s/network cap), compare table
  Free/Starter/Pro/Studio/Bundle, **$15 text-fetch top-up = 500
  credits, never expires**, Stripe checkout new tab, sign-in first.
- Plan prices $9/$19/$49 (annual $90/$190/$490) are **not in the
  pricing fetch** (cards render via JS; extractor drops them) but
  **are** stated on the fetched sample page in both envs, and in
  local `pricing.html` meta. Absent-from-fetch ≠ absent-from-page;
  parent browser must confirm cards render (§3.1). Stale search
  snippets (2–3 days old) showing $9/$19/$49 were not used as proof.

### Sample — PASS, preview = prod identical
- One verified @jack capture (2006-03-21), numbers labelled
  sample-only, 0 deleted verdicts claimed, live status "not
  checked", no invented rows, other 13 networks explicitly not
  claimed, unknown ≠ deleted, evidence-pack 7-file contents +
  SHA-256, "triage, not court-ready", FCRA/employment prohibition,
  dated "prepared 14 December 2026 — not a live result".
- Note: local `g` sample header ("one verified capture in an
  illustrative layout, nothing invented" + Read-this-first box)
  is **not in the fetched text** for either env — extractor drops
  page headers (same reason home nav/footer are missing), so this
  neither confirms nor denies `g` on preview.

### Terms — PASS, preview = prod (legal. rebranded PastProof)
- Northforge Labs LLC named (liability section), sales@ contact,
  refunds, subscriptions/passes/credits rules matching pricing
  (7-day grace, passes lapse, 1 credit = 1 recovered text, no
  text no charge, credits never expire), Studio seats up to 5
  accounts, FCRA not-a-consumer-report, no scraping/bypassing
  bot checks, triage-not-court-ready.

## 2. Findings / proof gaps

- **sev2-1 (proof gap, not a product defect): asset/build marker
  unobservable by text fetch.** Find `20261215` on preview and
  prod home: no match in either (extractor strips CSS/JS URLs).
  Preview and prod fetched text are byte-identical on home,
  pricing, sample, terms, dashboard — that proves copy parity,
  **not** same build. Every `g`-distinguishing marker (≥992px top
  header + Get started top-right, home Sample-result panel,
  "All 14 networks" default + broad checked, staging pill
  in-flow, Pro blurb "catfish, brand, research", admin
  "not capped" label) is DOM/CSS/JS state the extractor drops
  (find "Get started" / "Brand preview" / "Northforge" on home:
  no match, though local source has all three). Until the parent
  browser reads `?v=20261215?` in network/DOM, preview=`2ed8fb0`
  and prod=asset `20261215e` are parent-asserted, not verified
  here. Do not claim preview has the sev3/sev2-fix batch from
  this fetch.
- **sev1-1:** dashboard fetch resolves only to auth-loading
  ("Checking your sign-in…"); signed-out vs signed-in shell,
  login flash, and redirect behaviour are all browser-only proofs.
- **Claim-risk carried (prod):** prod pricing/terms already claim
  5 Studio seats, cloud-saved packs, and spendable text-fetch
  credits, while the seats/cloud-pack/replay-text web flows are
  the develop batch (docs/sev3-fixes-2026-12-15.md, local-verified
  in docs/VERIFY-LOCAL-2026-12-15.md). If prod is still `e`,
  those claims are ahead of prod features until develop merges —
  parent browser confirms which env actually has the buttons
  before any marketing copy repeats the claims.

## 3. Live-proof checklist for parent browser (exact states)

Setup: one visible browser, tabs not windows; fresh profile/
signed-out first; preview before prod for anything that spends
credits or invites seats; screenshot each numbered state;
record asset `?v=` from network panel on first load of each env
(preview expect post-`e`, prod expect `20261215e` — report exact
value seen, mismatch = stop and report, don't proceed on stale).

### 3.1 Signed-out shell + asset marker (preview, then prod, then 4 brand hosts)
- [ ] Home 1440: top header, brand left, nav inline, Sign in +
  Get started top-right (exactly one Get started); Sample-result
  panel beside search, "Illustrative — not a live result".
- [ ] Home 390: Sign in/Get started reachable, no overlap, no
  dashboard tabs, no login flash on load/reload.
- [ ] Network select defaults "All 14 networks", broad checked.
- [ ] Preview only: "Brand preview (staging)" pill in-flow at
  page end, overlays nothing at 390/1440. Prod: no pill.
- [ ] Footer: Operated by Northforge Labs LLC + Terms/Privacy.
- [ ] Pricing: plan cards render $9/$19/$49, annual $90/$190/$490,
  Bundle $59; Pro blurb has no hiring claim; passes + $15 top-up
  buttons present (do not pay).
- [ ] Each brand host home/pricing/terms carries its own brand
  name/title; no upstream source name/link anywhere visible.

### 3.2 Sign-out → sign-in cycle (preview dev Clerk, then prod)
- [ ] Sign up email-only, 8-char password floor enforced;
  lands on dashboard (not home), plan = Free shown.
- [ ] Sign out → signed-out shell, no empty modal, no redirect
  loop; dashboard URL while signed out → sign-in prompt, not
  dashboard content, not stuck "Checking your sign-in…".
- [ ] Sign in again (email; Google if offered) → dashboard,
  same plan; reload dashboard → no login flash, stays signed in.
- [ ] Admin account: dashboard shows admin/unlimited, captures
  label "admin, not capped", no No-paid-plan, no upgrade prompts,
  no caps on search limits.

### 3.3 Search past bot check
- [ ] Signed-out free, single network, handle with known captures:
  Turnstile appears, passes, dated results return; limit 10.
- [ ] Signed-out all-networks: merged dated list, deleted
  highlighted, per-network answered/empty/**didn't-answer shown
  as didn't-answer, never 0**; record time + answered count.
- [ ] Open a capture: own snapshot viewer, no upstream name/link
  in URL bar or page; preserved text visible where present.
- [ ] Signed-in search: no Turnstile; admin search: no cap hit.
- [ ] Keyword search gating matches plan (locked state honest,
  not empty-results).

### 3.4 Seats / packs / replay (preview first; prod only to confirm absence/presence)
- [ ] Replay: results row "Fetch text" + bulk "Fetch text for
  shown results"; charge line matches server (included cap first,
  then 1 credit/recovered text); balance before/after on
  dashboard; no-text capture = no charge, honest message.
  Admin alone does **not** prove credit debit — use a non-admin
  account for debit + 402-at-zero state (text withheld).
- [ ] Cloud pack: "Save pack to cloud" beside evidence-pack
  button, quota/10MB/retention note visible; save → appears on
  dashboard; download → unzip → `sha256sum -c manifest.sha256`
  passes; counted once (report quota decremented by 1, not 2).
- [ ] Seats: Studio owner invites a test email John controls →
  invite email arrives (or UI honestly says unsent); invitee
  signs in with that email → Studio tier shown, caps lifted;
  owner revokes → invitee drops next request; seat count incl.
  owner ≤5, 6th invite refused with clear message.
- [ ] Prod spot-check only: are Fetch-text / Save-to-cloud /
  seats UI present on prod `e`? Report present/absent exactly —
  absent = claim-risk in §2 stands until merge; do not test-spend
  prod credits.

### 3.5 Close-out evidence to return
- [ ] Per env: asset `?v=` value, screenshots (signed-out home
  1440/390, pricing cards, dashboard admin + Free, search results
  + snapshot, seats list, pack on dashboard, replay charge line),
  search timing/answered counts, any state that differed from
  the expected wording above, quoted exactly.
- [ ] Verdict per item PASS/FAIL/UNPROVEN with sev counts;
  builder ≠ verifier — parent browser pass is the independent
  proof, this fetch is not.

## Sign-off scope

SIGN (fetch scope): 6 hosts up with correct brands, pricing/
sample/terms copy live and consistent preview↔prod, no upstream
naming, signed-out search shell copy correct. DO NOT SIGN on
this evidence: build/asset identity of either env, signed-in/
admin, sign-out→in, search past bot check, seats/packs/replay
live, checkout/money path, marketing.
