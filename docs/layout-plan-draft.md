# Layout + branding redesign — plan & build status

Scratch note for the 2026-11-27 layout split (John's brief 17:11 EST).
Recreated 2026-11-27 ~18:30 EST after the original draft file was lost;
status below reflects the build as it stands. Local only — no push
(the develop → main merge started ~18:12 EST does NOT include this
work; it ships in the post-merge batch push).

## Page list (built)

- **Home `/`** — search console. Tight hero, 3-step "How it works" strip,
  presets (with the Trust & safety link), free-tier box, console, licence
  card, slim pricing teaser. No `#source` picker, no `#osint-tools`, no
  `#pricing` section, no compare table, no "Want more power?" card.
  `#auth-area` untouched.
- **Pricing `/pricing.html`** — period toggle (Monthly default / Annual —
  2 months free / One-time), subscription cards (interim, issue #33),
  one-time cards with the real Stripe links from `web/config.js`, trial
  strip (issue #34, buttons disabled, no payment taken), compare chart,
  $15 top-up card (verbatim copy + honest ledger note, issue #32).
- **Research tools `/research.html`** — `#research-summary` (rows carried
  over from the homepage via sessionStorage), per-source filter `#source`
  (All archives default + 4 archives), the whole `#osint-tools` section
  verbatim (batch / diff / citations / evidence pack), Turnstile widget,
  dialog. No licence card, no pricing UI, no auth scripts.
- **Trust & Safety `/trust.html`** — the verbatim "Public archived posts
  only — a match proves a post existed on a date…" line + the verbatim
  Honest limits box (moved off the homepage, not deleted), the "Want more
  power?" honest-limits paragraph, abuse/takedown line with the contact
  email (see below).
- **Guides `/guides/` + 10 guide pages** — nav + `site.css`, tighter header.
- **Dashboard `/dashboard.html`** — nav + `site.css`; licence/billing/usage
  untouched. (Branding.js no longer clobbers its h1/title — opt-in fix.)

Shared nav: `web/nav.html` is the canonical snippet (copy-paste, not a
framework); `web/site.css` holds nav + pricing + research styling.
Nav: Search / Pricing / Research tools / Guides / Trust & safety /
Dashboard + Sign in (→ `/dashboard.html`).

## Where the trust content lives

- Homepage keeps ONE link: presets section, "What we check — and what we
  never do: Trust & safety."
- Everything else (the "Public archived posts only…" line, the Honest
  limits box, the "Want more power?" honest-limits paragraph, the
  "archiving is uneven by network" paragraph) lives on Trust & Safety.
- Trust signals as badges/icons are NOT on the homepage — they belong on
  Trust & Safety (TruthFinder pattern, see below).

## Pricing shape (approved model)

- Monthly default: Starter $9/mo, Pro $19/mo, Studio $49/mo.
- Annual: $90/$190/$490 per yr (2 months free).
- Bundle: one-time-only, $59 launch / $147 regular (real Stripe link,
  works in every view).
- One-time packs alongside: Starter $9 / Pro $19 / Studio $49 launch;
  regular $19/$29/$99/$147. Existing Payment Links in `web/config.js`
  unchanged — no invented links.
- Monthly/annual checkout buttons are placeholders ("Subscriptions
  coming soon" dialog, issue #33) — the subscription build wires them.
- Trial/sample entry points sit with the subscription pricing: 7-day free
  trial, $0.50 Sample pass, $1 Taster, $5 Week Pro (issue #34, all
  disabled until that build lands).
- Caps everywhere: free 25/3/3, starter 250/7/10, pro 2,500/14/50,
  studio 25,000/14/200; Studio evidence reports are a finite 10, never
  "unlimited".

## Auto-search-all (console)

- The console has NO "Archive source" picker. Every search runs all four
  archives (Wayback CDX + Arquivo.pt + Ghostarchive + Common Crawl;
  MemGator via TimeMaps) and merges the results; caps apply to the MERGED
  set per search. Default/only mode is all-archives.
- The per-source filter lives on the Research tools page only (advanced
  override, for evidence provenance). It narrows the rows the tools see;
  it does not change what a search or a batch runs.
- Batch stays Wayback-only (its `checkTarget` uses CDX). Wiring
  multi-archive batch is issue A's build, not this layout build.
- Diff / citations / evidence-pack read rows via `WS_CONSOLE.getRows()`,
  so the research-page filter applies to them; batch sets its own rows
  via `setOsintRows`.
- The drafted auto-search issues (A/B/C, `docs/issues-draft-auto-search.md`)
  are still NOT filed — filing A timed out on its approval card; do not
  retry without John's say-so.

## Competitor references (checked 2026-11-27 ~17:50 EST, via text
fetches — NOT live browser visits)

- **Hunchly** (hunch.ly + /pricing; pricing page JS-heavy, little text):
  three-step Capture→Organize→Report, testimonial-led, separate pricing
  page, free trial no card. Taken: three-step strip on the homepage;
  separate pricing page.
- **ProofSnap** (getproofsnap.com, full): hero states problem + price +
  trial terms up front, "Start without installing anything", downloadable
  sample evidence package, three capture-option cards, "Verifiable even
  without us" trust section. Taken: hero states price/trial terms;
  three-option cards; trial/sample strip on the pricing page.
- **TruthFinder** (truthfinder.com): BBB A+ badge, "Unlimited Searches",
  icon grid of report contents, 60,000+ 5-star reviews + press logos.
  Taken: trust signals as badges/icons, kept on Trust & Safety rather
  than the homepage.
- **Brand24** (brand24.com): benefit-led icon sections, big numbers
  (25M sources / 25B+ mentions / 154 countries), source-logo strip,
  separate /prices/ page, 14-day trial no card. Taken: separate pricing
  page; benefit-led sections.
- **Social Catfish** (blog page fetched): search-first homepage, free
  preview match count before pay, trial $5.73/3-day → $27.48/mo
  auto-renew. Taken: search-first homepage (console is the hero, not a
  marketing wall).
- **Spokeo** (spokeo.com fetch BLOCKED by policy — do NOT retry):
  patterns from search summaries only.
- **Page Vault** (homepage not fetchable): patterns from third-party specs
  + competition report — annual tiers Solo/Team/Professional/Enterprise,
  On Demand one-time jobs $199/$299/$349, affidavits + chain-of-custody.
  Taken: evidence/affidavit framing on the research page, trust content
  on its own page.
- Patterns taken overall: nav menu + page split (all); three-step hero
  strip (Hunchly/ProofSnap); pricing as its own page with a period toggle
  (Hunchly/Brand24); trust/limits content moved to its own page,
  homepage keeps only a link (all); search-first homepage (Social
  Catfish); trial/sample entry points beside subscription pricing
  (ProofSnap).

## Deviations from the original plan

- **State bridge (`web/state.js`, new):** the research page needs the
  homepage's rows. Added a sessionStorage bridge (`ws_rows_v1`, 5000-row
  cap ≈1 MB, `filterBySource` fails OPEN on unknown values) + `web/state.test.js`
  (17 checks). `web/research.js` (new) restores rows and renders the
  summary. `console.js` / `render-rows.js` / `modes.js` / `batch.js` save
  rows with meta on every search/batch/diff.
- **Branding.js opt-in:** `applyBranding` now scopes the page-copy
  rewrites (title, h1, tagline, footer, meta, canonical, JSON-LD,
  default-preset click) to `<body data-brand-page="full">` (index.html
  only). Every page still gets the accent, `data-brand` /
  `data-umbrella` / `data-default-preset`, and the nav wordmark.
  Side-effect fix: dashboard.html's h1/title are no longer clobbered.
- **Middleware title-only treatment:** `functions/_middleware.js` gives
  the new pages title/og:title/twitter:title/og:site_name only — no meta
  description, no h1/footer rewrite, and NO canonical/og:url rewrite to
  the brand root (that would tell crawlers the pricing page IS the
  homepage). Sitemap: `/pricing.html` (0.9, weekly) + `/research.html`
  (0.7, monthly). `_redirects`: `/pricing` → `/pricing.html` (was
  `/#pricing`), `/research` → `/research.html`.
- **Batch/diff Turnstile token fix:** `runBatch` / `runDiff` now call
  `ensureSearchToken()` first (on research.html there may never have
  been a console search to obtain a token); `console-fetch.js` guards a
  missing `#status` on that page.
- **Pricing default period is Monthly** (subscriptions are the approved
  main model). Flip with one word (`renderPeriod("monthly")` in
  pricing.html) if John prefers the working checkout first.
- **Keyword input enabled by default** on the console (no `disabled`
  attr); the Pro gate is enforced by the dialog, not by disabling the
  field.
- **research.html does NOT load** `render-rows.js`, `url-mode.js`,
  `datepickers.js`, `auth.js`/`auth-ui.js`, `analytics.js`, or
  `pricing-ui.js` — nothing on that page calls them.
- **The nav's "Sign in" link goes to `/dashboard.html`** — the nav never
  duplicates the homepage's `#auth-area` mount, so sign-in wiring is
  untouched (do NOT touch `web/auth-ui.js`, `web/auth.js`, `web/_headers`).

## Contact email (John's call 2026-11-27 18:00 EST, wired by the parent)

- Contact/order email: **sales@deletedproof.northforgelabs.dev** (NOT
  clumsysmurf30@gmail.com). Wired in `web/config.js` (5 email-checkout
  mailto links) + `web/trust.html:117` (abuse-report line). Zero
  `sales@example.com` left in `web/` — verified 2026-11-27 ~18:30 EST.
- Licence sender stays **licences@deletedproof.northforgelabs.dev**
  (RESEND_FROM, already set). No test asserts the old placeholder
  (test_licence.py's `e2e@example.com` is a dummy buyer email).
- Inbound plan: Cloudflare Email Routing forwards sales@ to John's Gmail
  (Gmail never appears anywhere public). John's steps left: Resend
  account + Sending-access API key + domain verification, then Email
  Routing setup. Full detail: `docs/email-setup.md` §4.
- Credits system (#32) is being built on a parallel track (Clerk
  public_metadata display + D1 ledger authority, $15 = 500 credits,
  never expire). The pricing page's top-up note already points at it.

## Files changed (layout build, local only)

New: `web/site.css`, `web/nav.html`, `web/state.js`, `web/state.test.js`,
`web/research.js`, `web/pricing.html`, `web/research.html`,
`web/pricing-ui.test.js`.
Edited: `web/index.html`, `web/pricing-ui.js`, `web/console.js`,
`web/arquivo.js`, `web/render-rows.js`, `web/modes.js`, `web/batch.js`,
`web/console-fetch.js`, `web/diff.js`, `web/branding.js`,
`web/branding.test.js`, `web/trust.html`, `web/dashboard.html`,
`web/guides/index.html` + 10 guide pages, `functions/_middleware.js`,
`functions/middleware.test.mjs`, `web/sitemap.xml`, `web/_redirects`.
E2E updated (same split): `tests/e2e/conftest.py`, `test_arquivo.py`,
`test_ghostarchive.py`, `test_commoncrawl.py`, `test_url_mode.py`,
`test_pricing.py`, `test_osint_tools.py`, `test_failure_paths.py`,
`test_dashboard.py`, `test_licence.py`, `test_branding_modes.py`,
`test_search_controls.py` (merged-aware assertions + empty mocks).
Credits wiring: `web/dashboard.html` (script + `#credits-balance` div).

## Verification (2026-11-27 ~18:30–23:50 EST, local)

- pytest: **183 passed, 1 skipped** (160 at the layout build; +23 from
  the credits track).
- Node web tests: **all 23 files pass** (22 layout + credits-ui).
- Middleware test: **593/593 checks passed**.
- Dev-server smoke (port 8903): `/`, `/pricing.html`, `/research.html`,
  `/trust.html`, `/dashboard.html`, `/guides/`, `/sitemap.xml` all 200;
  homepage has no `#source` / `#osint-tools` / `#pricing` section /
  "Want more power", keeps `#go` + `#auth-area` + `data-brand-page="full"`;
  pricing has `#plans`, period toggle, trial strip, `#chart`,
  `#topup-buy`; research has `#source` filter, `#osint-tools`,
  `#batch-go`, `#diff-go`, `#cite-build`, `#research-summary`; trust has
  the verbatim "a match proves a post existed on a date…" line and the
  verbatim honest-limits box; no CLI bleed ("pipx" / "command line" /
  "pip install") on the new pages.
- E2E (Playwright, local dev server): test_arquivo 8/8, ghostarchive +
  commoncrawl + url_mode 16/16 (incl. the live URL-mode probe),
  pricing 12/12, osint_tools 13/13, failure_paths 7/7, dashboard +
  dashboard_server 14/14, search_controls 6/6 (after the fixes below).
  Full suite: **130 passed, 5 failed, 1 skipped** (731s) — all 5 in
  test_search_controls.py, all addressed (see "Bugs the E2E run caught").
- NO live preview check (forbidden until after the merge + push; the
  live preview is the old build and sign-in was mid-fix — re-probe #6
  went GREEN ~18:10 EST and the merge hold was lifted; merge develop →
  main started ~18:12 EST).

## Bugs the E2E run caught (fixed in this build)

- **Pricing page never rendered cards (`cfg` undefined).** `cfg` is
  defined only in `web/console.js`, which pricing.html deliberately
  does not load — pricing-ui.js threw `ReferenceError` at load and
  `#plans` stayed empty. All 12 pricing tests failed on `#plans .plan`.
  Fixed in pricing.html's globals shim: `var cfg =
  window.WAYBACK_SOCIAL_CONFIG;` (same block that defines `$`/`showDlg`).
  Lesson: the curl smoke test only proves HTTP 200, not JS rendering —
  the E2E suite is what proves a page works.
- **Console's Evidence pack button dead on the homepage
  ("Nothing to pack yet").** evidence-pack.js `currentRecords()` needs
  `window.WS_CITATIONS`, but the split removed citations.js from
  index.html. Fixed: citations.js loads on index.html again (before
  evidence-pack.js); its init is fully guarded, so it only provides
  `recordsFromRows` there. Test
  test_evidence_free_block_dialog_no_cli_text proves it.
- **Batch test race.** runBatch sets the 'Skipped' note on
  `#batch-status` synchronously before the token check + job run, so
  waiting on 'Skipped' matched instantly and read empty results.
  test_batch_bad_line_plus_valid_target_runs now waits for the final
  'Batch done' status (which re-attaches the notice). Product behaviour
  unchanged (pre-existing wart, documented in the test).
- **Search-controls live tests vs merged search.** The date-range test
  pinned "Found 20 capture(s)" / "Wayback: 20" — live merged counts
  vary run to run (Wayback 20 once, 40 the next; GH adds 7). Now
  asserts the shape (Found + Wayback contributing + exactly 20 rendered
  rows, all in range). The mocked stop/resume test only mocked CDX —
  live Arquivo/GH/CC rows leaked in (9 rows, expected 2); it now mocks
  the other three empty. Pause/resume + stop/sample passed on re-run.
- **Full-suite 8902 port race (harness, not product).** Tests 3–5 of
  the full run failed with ERR_CONNECTION_REFUSED: the dev server on
  fixed port 8902 died mid-run. The runner's own comment documents
  this race ("a sibling keeps starting/stopping its own server on
  8902"). Single probes + the isolated pause test pass with the server
  alive; dev-server.mjs has try/catch per request but no
  unhandledRejection guard — worth adding if the race recurs. Mitigation
  for now: don't start a second E2E batch while one is running.

## Credits wiring (issue #32 handoff, 2026-11-27 ~18:42 EST)

- `web/credits-ui.js` (built by the credits track, all green locally)
  is now wired into `web/dashboard.html`: `<script
  src="credits-ui.js"></script>` after auth.js (line 114; auth.js 113,
  auth-ui.js 115 — auth files untouched), plus `<div
  id="credits-balance"></div>` inside the Usage card (line 57).
- Behaviour per docs/credits-ledger.md §5: prefers #credits-balance,
  else #usage, else #account-card; server balance first (GET
  /api/credits/balance), Clerk metadata mirror fallback (labelled "from
  your profile"), renders nothing when signed out. Signed-out dashboard
  E2E (14/14) proves no visible change and no console errors for
  signed-out visitors. credits-ui.test.js passes.
- Pricing page's top-up note already points at the ledger (#32).

## Merge status

- **Merge develop → main LANDED as PR #35** (~18:42 EST). The live site
  is the new build. This layout + credits-wiring work is still LOCAL
  ONLY — it ships in the post-merge batch push (parent batches pushes).
  No push, no filing, no purchases from this track.

## Deliberately left out / needs a decision

- Pricing default period: monthly vs one-time (one-word flip).
- Top-up button stays live before the credits ledger (#32) lands — the
  note discloses that bought credits are honoured once it lands.
- Auto-search issue filings (A/B/C) still blocked on John's say-so.
- #27 private-key route; #28 sales-tax flag for the subscription build.
- The E2E pricing tests run against BASE_URL (local static server in the
  runner) — they will fail against the live v1.3 site until the deploy
  (no `/pricing.html` there yet); expected, not a regression.
