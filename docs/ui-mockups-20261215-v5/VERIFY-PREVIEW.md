# ArchiveCheck v5 — independent preview verification (2026-12-15)

Verifier: independent subagent, not the builder. Target as assigned:
preview `develop.deletedproof.pages.dev`, commit `2ed8fb0`.
Method: viewed local screenshots `docs/ui-screenshots-v5-local/`
(50 PNGs = 10 pages × 320/390/768/1024/1440; read home/pricing/
dashboard/sample/trust/guides/terms/privacy/research/404 at 320,
home/pricing at 1440, top-crops of the rest), compared against v5
mockup renders (01 home, 04 dashboard at 1440), fetched preview
pages as text (home, pricing, sample, trust, guides, dashboard,
research, terms, privacy, 404), and grepped local `web/` source for
auth/admin/upstream claims. No live browser, no signed-in account:
signed-in and deployed-commit truth cannot be proven from here and
are stated as unproven, never assumed.

## Verdict: DO NOT SIGN (full preview) — sev4=0, sev3=1, sev2=6, sev1=4

Signed-out preview content is live and matches local copy; that part
passes. The full preview does not sign: signed-in/admin state and
the deployed commit are unproven (sev3-1), and the built desktop
shell diverges from the v5 mockup John is being asked to accept
(sev2-1..3). Builder reported sev4=0 sev3=0 sev2=1; independent
pass disagrees, mainly because "local screenshot = preview proof"
and "sidebar shell = v5 top-header shell" were collapsed states.

## Checklist

- Preview pages fetchable: PASS (signed-out). All 10 fetched pages
  return real ArchiveCheck content, crawled <1 min before fetch
  (home 11 min — sev1-2). Pricing passes/trial/grace copy, sample
  honest-limits copy, trust/terms/privacy operator + FCRA copy, and
  guides index all match local source/screenshots. Dashboard fetch
  shows only "My account / Checking your sign-in…"; research fetch
  is near-empty (JS-gated). Neither proves signed-in rendering.
- Deployed commit `2ed8fb0` / asset `20261215f`: UNPROVEN. Text
  fetch strips headers/scripts, so no commit or asset marker was
  seen on the preview itself. Local source carries `20261215f` +
  `v5.css` on all 10 main pages and all 10 guide subpages, but
  local ≠ deployed. Needs a live-browser/network check of the
  asset URL on the preview host.
- Sign-up at top, all pages: PASS at 320, FAIL at 1440 (sev2-1).
  At 320 every page (home, pricing, sample, trust, guides, terms,
  privacy, 404; dashboard/research redirect to home locally) shows
  brand + Sign in + Get started on one top line. Source confirms
  exactly one "Get started" per page incl. guide subpages. At 1440
  there is no top header: Sign in / Get started sit mid-left-
  sidebar under the nav — visible in first viewport, but not "top"
  and not the v5 mockup's top-right header.
- v5 match: PARTIAL (sev2-2, sev2-3). Matches: headline/tagline,
  Handle/Post URL/Keyword(Pro) tabs, pricing cards + RECOMMENDED
  badge inside card, 3-option period toggle, compare table with
  swipe hint, footer operator line, dense cards, no upstream names
  in visible copy (only script filenames / internal option values
  in research.html; visible labels are generic "Index" etc.).
  Diverges: (a) desktop shell is a left sidebar, mockup is a top
  header; (b) mockup's sample-result panel beside search at 1440
  is absent — built home is one tall search card, dates stacked,
  much longer; (c) accent is indigo/blue, mockup green (builder
  notes brand tokens parked — still a visible v5 delta for John);
  (d) network defaults to "X / Twitter" with All-networks
  unchecked, mockup/FLOWS default is All 14 networks.
- Shells signed-out/in: signed-out PASS (no dashboard tabs/bottom
  nav; sidebar Search/Pricing/Guides/Trust at 1440, top bar only
  at 320; 404 now has shell + footer). Signed-in UNPROVEN
  (sev3-1): local dashboard-*.png and research-*.png are byte-
  identical to home-*.png at every width (md5 match — redirect,
  Clerk unconfigured locally), and preview dashboard fetch never
  resolves past "Checking your sign-in…". No evidence here for
  signed-in landing, no-login-flash, bottom nav, or compact
  account bar.
- Overflow: PASS with sev2-4. All 50 PNG widths exactly match
  their nominal viewport; no clipped hero copy at 320 (mockup
  sev2-2 fixed); pricing toggle shows all 3 options at 320;
  compare table scrolls internally with "Swipe table sideways"
  hint and visible cut-off. But the staging brand-preview pill
  overlaps page content at 320 on every page (covers the
  "Handle / username" label on home, card text on pricing/trust/
  terms/privacy) — on preview this is what John sees.
- Admin/copy claims: source PASS, live UNPROVEN, two copy
  conflicts (sev2-5, sev2-6). Source: "Admin · Unlimited" badge,
  Unlimited captures/text-fetches/evidence/seats (seats cap fix
  present, dashboard.html:387-393). Not seen rendered anywhere —
  no signed-in screenshot exists. Conflicts: pricing Pro blurb
  "For regular checks: catfish, hiring, brand"
  (web/pricing-ui.js:63) markets hiring use while trust/terms say
  never for employment/FCRA decisions; sample page header claims
  "Exactly what a report looks like — fully unlocked, nothing
  held back" while its own body says illustrative, one verified
  capture, snapshot described not linked.

## Findings

sev3 (blocks sign):
1. Signed-in/admin + deployed-commit truth unproven on preview.
   Dashboard/research evidence is a redirect locally and a
   "Checking your sign-in…" shell on preview fetch; commit
   `2ed8fb0`/asset marker never observed on the preview host.
   Sign requires a live-browser pass signed in as admin on
   develop.deletedproof.pages.dev (landing, Unlimited everywhere,
   no upgrade/no-plan, compact account, asset version in network)
   or explicit scope reduction to signed-out only.

sev2 (fix / John's explicit accept):
1. Desktop auth not at top: Sign in/Get started mid-sidebar at
   1440 vs v5 top-right header and the "sign-up top all pages"
   rule. 320 passes.
2. Desktop home ≠ v5 mockup: no sample-result panel beside
   search, sidebar shell instead of top header, indigo vs green
   accent. John must accept this delta or it gets built.
3. Search defaults to X / Twitter, All-networks unchecked —
   contradicts FLOWS "all-14 default" and the aggregator model;
   a first search silently checks one network.
4. Staging brand-preview pill overlaps content at 320 on all
   pages (label/card text covered). Compact, but still covering
   the task on the exact host John reviews.
5. Pricing markets "hiring" (Pro blurb) vs trust/terms FCRA
   prohibition on employment use — claim conflict, legal-adjacent.
6. Sample header overclaims ("exactly what a report looks like —
   fully unlocked") vs its own honest-limits body.

sev1:
1. Admin KPI sub-label "captures per search (cap)" under
   "Unlimited" (dashboard.html:392) — cap wording in admin view.
2. Preview home crawl was 11 min old vs <1 min for other pages —
   home freshness on preview is the weakest evidence; recheck live.
3. 404 at 320/1440 is mostly empty space between links and footer
   (acceptable for 404, below v5 density bar).
4. Auth-loading header shows Get started before Sign in resolves
   (builder-reported sev1, agreed; not independently observed).

## Sign-off scope

Signed-out preview content/copy: PASS as fetched. Full preview
(signed-in, admin, deployed commit, desktop v5 fidelity): DO NOT
SIGN until sev3-1 is proven live and sev2-1..3 are fixed or
explicitly accepted by John as the built direction. Prod/main
untouched by this pass; nothing was fixed, per assignment.
