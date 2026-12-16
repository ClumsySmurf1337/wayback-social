# ArchiveCheck mockups v5 — research trace (2026-12-15)

Resume authorized by John ("continue everything"). Scope: mockups + critique
evidence only. No site code built/deployed in this track.
Tier: standard (visual proof, reversible, no money/publish).
Prior rejections driving v5 (v1–v3, memory topic): no home page seen,
mobile-only rendering, sign-up at bottom, weird tables, sparse/big empty
spaces. v4 inspected visually 2026-12-15: header nav+auth left-clustered,
stretched "Free plan" pill, thin sample, large empty right/bottom at 1440.

## Sources checked this round
- Competitors/aggregators (search 2026-12-15): PeekVault, Deleted Tweet
  Finder/Xtracticle, Xarchive (John's example = learn-from, not spec),
  waybacktweets comparison. Pattern: single handle/URL input first, dated
  newest-first list, deleted marked, snapshot per post, honest gaps
  ("only what was captured"), no account needed for first look.
- Pricing/compare (NN/g comparison-table guidance via 2026 summaries):
  ≤5 options, plans=columns/features=rows, same attributes every column,
  short cell values, sticky plan headers, deciding rows first, repeat CTA
  under table, phone = stacked cards + scrollable table with fixed first
  column / visible cut-off, prices shown not hidden, unit next to price.
- Dashboard shell (shadcn dashboard blocks / TailAdmin, v3 mapping):
  persistent sidebar desktop → drawer/bottom-nav compact, site header,
  KPI row 4, chart+side panel 8/4, data table workhorse, status text+color.
- Material 3 breakpoints: compact <600 (bottom nav), medium 600–839 (rail),
  expanded 840–1199, large 1200–1599, XL 1600+; reveal/divide/reposition
  per breakpoint. Apple HIG/WCAG: ≥44px targets, 16px margins, 4.5:1 text.
- Canon: FOUNDATION.md, design-development-workflow.md §§2–3/9/14,
  v3 FLOWS/ORGANIZATION-AUDIT, pricing.yaml (single source of truth),
  memory topic archivecheck (aggregator model, shells, copy placement).

## Applied
| Finding | Where in v5 |
|---|---|
| Search input is the hero task; one input, handle/URL/keyword tabs | 01 home left column, above fold all widths |
| Dated merged list, deleted highlighted, preserved text, own snapshot | 01 sample panel (4 rows), 05 results cards |
| Honest gaps: didn't-answer ≠ 0, unknown ≠ deleted | 05 coverage strip 11/14 + 3 didn't answer; Unknown badge distinct |
| Sign-up placement: header right, primary, never bottom-only | Every signed-out header: Sign in + Get started; 03 form at top |
| Compare = real table, ≤5 cols, short values, CTA repeated below | 02 pricing: 4 plan cards + compare table (Free/Starter/Pro/Studio) |
| Tables only where comparing/scanning rows | Pricing compare, dashboard recent searches, results coverage; posts = cards (text length varies) |
| Dashboard shell: sidebar ≥1024, bottom nav <768, KPI×4, 8/4 chart+usage | 04 dashboard |
| Responsive set, not mobile-only, no mobile-first claim | Renders 320/390/768/1024/1440, home presented first |
| Dense real UI, fake data realistic volume | Every screen full content, no sparse hero wall |
| Signed-out ≠ signed-in shells; no pricing in dashboard search | 01–03 marketing nav; 04–06 app shell, footer link only |
| Admin uncapped, no caps/upgrade/no-plan copy to admin | 04 Admin · Unlimited, usage "Unlimited", no upgrade CTA |
| No upstream names/links; own index/viewer wording | "ArchiveCheck index", "View snapshot" (own viewer) everywhere |
| Aggregator: all sources × 14 networks, user picks no source | "All 14 networks" default, no source picker anywhere |

## Rejected (+reason)
- Competitor single-network focus / naming archive sources — contradicts
  locked aggregator + disclosure canon.
- v4 left-clustered header, stretched pills, thin sample — hierarchy/density fail.
- Chips that look selectable for network list on home (v2/v3 audit) — plain text.
- Full-width segmented control stretched at desktop — sized to content.
- Pricing calculator — NN/g: slow/error-prone; sample scenario line instead.
- Dark/neon OSINT aesthetic (Dribbble trend) — trust/legal audience, canon clean Bootstrap/TailAdmin.

## Deferred
- Brand-host variants (DeletedProof/HandleHistory/PostTrace/PastProof accent
  swaps) — same shell, token swap; mockup apex ArchiveCheck only, note in flows.
- Dark mode, chart library choice, animation — build phase, after John accepts v5.
- Evidence-pack/account screens full mockups — state sheet (06) covers entry
  states; full screens next round if John wants them before build.
