# ArchiveCheck mockups v5 — independent verification (2026-12-15)

Verifier: independent subagent, not the builder. Read FOUNDATION.md,
README-LEFT-OFF.md, RESEARCH-TRACE.md, FLOWS-STATE-COPY.md, CRITIQUE.md;
viewed renders 01 home, 02 pricing, 04 dashboard, 05 results at
320/390/1440 (12 PNGs, full-page); grepped mockups.html. Nothing fixed —
report only, per assignment. Mockup ≠ implementation; this signs the
direction for John's accept/reject, not a built site.

## Verdict: SIGN (direction) — sev4=0, sev3=0, sev2=7, sev1=4

Builder reported sev2=2 sev1=2; independent pass finds more sev2s
(below). None blocks presenting v5 to John; all sev2s are build/first-
iteration fixes, and admin + 320 must be re-verified after fixing.

## Checklist

- Home first: PASS. Flow order 01→06, README presents home first;
  30 PNGs = 6 screens × 320/390/768/1024/1440.
- Search first viewport: PASS all widths viewed. 1440 search card +
  sample side by side above fold; 390/320 headline→search card with
  Handle/Post URL/Keyword(Pro), All-14 default, Search archive CTA
  before sample. No source picker; keyword needs no network.
- Sign-up top: PASS. Sign in + Get started top-right, single line at
  320/390/1440 on home and pricing; never bottom-only (extra
  "Get started free" strip lower on home is a repeat CTA, not the only).
- Tables compare: PASS at 1440 (4 plans × 12 features, short values,
  prices in headers, CTA row repeated under table). Compact: internal
  scroll + swipe hint + visible cut-off (390 shows Free+Starter,
  320 Free only) — usable, see sev2-3/4 for affordance gaps elsewhere.
  Posts are cards, coverage/recent are tables — right tool each place.
- Admin uncapped: MOSTLY PASS, one failure (sev2-1). Dashboard/results
  show Admin · Unlimited, usage Unlimited ×4, no upgrade/no-plan copy
  (grep: "upgrade" only home strip + signup free card; "no plan" only
  in states-sheet meta copy explaining its absence).
- No upstream names: PASS. Grep of mockups.html for
  wayback/archive.org/arquivo/ghostarchive/common crawl/memgator/
  cache names/xarchive = 0 hits. Wording is "ArchiveCheck index",
  "View snapshot", "Every source checked automatically — no source
  to pick." Footer operator line ×6 scenes.
- Signed-out/in shells: PASS. Signed-out: Pricing/Guides/Trust +
  auth, no dashboard tabs/bottom nav (nav links hide <768, auth stays).
  Signed-in: sidebar ≥1024, bottom nav Dashboard/Search/Evidence/
  Account compact, no pricing in nav/search (footer link only).
- Partial ≠ zero: PASS, exemplary. Results banner "11 of 14 networks
  answered. TikTok, Twitch and Medium didn't answer — that's not zero
  results. Retry those 3"; coverage rows show "Didn't answer" badge
  spanning captures/deleted (not 0), distinct from answered-zero rows
  (Facebook/YouTube 0 deleted) and from Status unknown ≠ Deleted ≠
  Still live badges. Counts reconcile: 54+31+22+12+9=128 captures,
  9 deleted, 9+28+4=41 unique.
- Density / no empty: PASS. Every viewed screen is dense real UI
  (sample rows, KPI×4, chart+usage 8/4, recent table, evidence cards,
  coverage+export rail); no sparse hero wall at 1440, no stretched
  pills. Gap above compact bottom nav is full-page-render artifact.
- Copy duplicates: PASS with sev1 note. No duplicated sentences
  (automated check); tagline home-only ×1; free-limit/upgrade copy
  only in signed-out/free contexts. Sample-report CTA appears twice
  on home (sev1-3).

## Findings

sev2 (fix in build / first iteration; re-verify 1+2):
1. Admin shown a cap: dashboard Usage "Seats — 5 (Studio)" at all
   widths contradicts FLOWS acceptance "no cap text anywhere" for
   admin and "Unlimited everywhere". Builder's matrix check missed it.
2. 320 home right-edge clipping: hero copy and "Networks checked"
   line run flush/clipped at the right edge (390 has proper padding)
   — horizontal overflow at 320 to find and fix.
3. Pricing toggle hides third option compact: "One-time packs" is
   off-screen at 320 and truncated at 390 with no scroll affordance
   (segmented control scrolls internally, nothing signals it).
4. Dashboard recent-searches table cut off at 320/390 (Deleted/When/
   Open off-screen) with no swipe hint — pricing table has one,
   dashboard doesn't.
5. Coverage table names only 8 of 14 networks; "6 more networks
   answered with no captures" doesn't say which — per-cell outcome
   (FOUNDATION) wants each network's outcome identifiable.
6. Compact signed-in has no top bar/avatar: no visible account/
   sign-out entry except bottom-nav Account (builder sev2, agreed).
7. Brand-host variants + evidence/account full screens not mocked
   (deferred in trace; John's call, builder sev2, agreed).

sev1:
1. Dashboard chart has no axis labels (builder, agreed).
2. "Most popular" pill overlaps Pro card border (builder, agreed).
3. Home duplicate sample CTA: "See a sample report" under search +
   "See full sample report →" in sample panel.
4. Doc inaccuracy: RESEARCH-TRACE says sample panel 5 rows; renders
   show 4. Fix doc or panel so evidence matches claim.

sev3=0, sev4=0. No finding blocks John seeing/accepting the direction.
Sign-off scope: mockup direction only — build must use Bootstrap
5.3.9 components per mandate, fix sev2s, then E2E all hosts/states
with a fresh independent pass (local/mockup ≠ live).
