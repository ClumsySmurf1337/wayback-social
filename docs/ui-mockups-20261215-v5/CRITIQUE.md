# Mockups v5 critique (2026-12-15) — heuristic pass, sev 0–4

Method: NN/g heuristics + Gestalt + state/copy matrix check against
FLOWS-STATE-COPY.md, screenshot review of 01 home (1440/390), 02 pricing
(1440/320), 03 signup (1440), 04 dashboard (1440/390), 05 results
(1440/390), 06 states (1440); all 30 renders produced (6 screens ×
320/390/768/1024/1440). Automated: upstream-name grep = 0 hits;
footer operator line ×6 scenes; Get started in every signed-out header.
Honesty note: this is the builder's structured critique pass, NOT an
independent evaluator (subagent depth limit — no child agents). Parent
should run one independent verifier before John sign-off; sev counts
below are builder-reported.

## Round 1 findings → fixed
- sev3: 320px pricing plan cards 2-col cramped, CTA wrapped word-per-line
  → plans stack 1-col <640, 2-col 640–1023, 4-col ≥1024. Verified re-render.
- sev3: segmented controls wrapped/stretched (home Keyword, pricing toggle)
  → nowrap + internal scroll, content-sized. Verified.
- sev3: header Sign in/Get started wrapped to 2 lines at 320 → nowrap,
  smaller type/padding <430. Verified: single line, sign-up top-right.
- sev2: compare/recent tables cut off with no scroll affordance → swipe
  hint <640, sticky first column, table scrolls internally (page doesn't).
- sev2: signup desktop sparse below fold → free-plan-includes card added.
- sev1: wrapped CTA text left-aligned → centered. Sidebar glyph icons
  inconsistent (mockup only; build uses real icon set).

## Remaining (after fixes)
- sev4: 0 · sev3: 0 · sev2: 2 · sev1: 2 (builder-reported)
- sev2: dashboard/results have no top bar on compact (bottom nav only);
  account/sign-out entry point on compact needs a header avatar at build.
- sev2: brand-host accent variants + evidence/account full screens not
  mocked (deferred in research trace, John's call).
- sev1: chart has no axis labels (mockup); build needs labelled axis/tooltip.
- sev1: "Most popular" pill overlaps card border (intentional, check at build).

## Matrix checks passed
Home first in flow order; search + Get started in first viewport all
widths; signed-out shell has no dashboard tabs/bottom nav; signed-in has
no pricing in nav/search (footer only); admin Unlimited ×10 mentions, no
caps/upgrade/no-plan on dashboard/results; didn't-answer ≠ 0 (results +
states); unknown ≠ deleted badges distinct; keyword needs no network;
compare = table (plans×features, CTA repeated under table); posts = cards
(variable text), coverage/recent = tables; prices/caps match pricing.yaml;
footer identical 6/6; no upstream names/links (grep 0); responsive set
320–1440 rendered, no mobile-only/mobile-first claim.
