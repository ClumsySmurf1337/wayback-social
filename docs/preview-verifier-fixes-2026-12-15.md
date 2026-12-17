# Preview verifier sev2/sev1 fixes — builder report 2026-12-15

Scope: `docs/ui-mockups-20261215-v5/VERIFY-PREVIEW.md` sev2-1..6 +
sev1-1, develop only. Sev3 feature batch (replay-text/credits,
cloud packs, Studio seats) kept intact; its tests still pass.
Asset version bumped 20261215f -> 20261215g on every page.

- sev2-1/2 desktop shell: signed-out >=992px is now the v5 top
  header (brand left, nav inline, Sign in + Get started top-right)
  on every page; signed-in keeps the sidebar (v5 dashboard mockup);
  hint=1 unconfirmed keeps sidebar to avoid shell flash.
- sev2-2 home: illustrative Sample result panel beside search at
  >=992px (7fr/5fr grid), stacked after search on compact. Panel
  shows the one verified @jack capture plus labelled example rows;
  no invented counts/rows. Search field rows no longer wrap
  half-empty (legacy grid gap vs Bootstrap cols).
- sev2-3 all-networks default: select = "All 14 networks",
  broad checkbox checked on load; presets sync select+checkbox.
- sev2-4 staging pill: brand-preview is in-flow at page end
  (position:static), never overlays content at any width.
- sev2-5 hiring/FCRA: pricing Pro blurb no longer markets hiring
  ("catfish, brand, research"); trust/terms FCRA prohibition stays.
- sev2-6 sample overclaim: header + meta no longer claim "exactly
  what a report looks like / fully unlocked"; states one verified
  capture in an illustrative layout, nothing invented.
- sev1-1 admin label: captures KPI sub-label is "admin, not
  capped" for admin, "(cap)" only for capped plans.

Evidence (builder-run, independent verifier still owed):
- pytest tests/ (excl. e2e): 297 passed. Full CI node list green
  incl. sev3-features 7/7 and sev3-ui 6/6.
- Screenshots: docs/ui-screenshots-v5-fix-20261215/ — 50 PNGs
  (10 pages x 320/390/768/1024/1440), zero horizontal overflow;
  geometry at 1440: Get started x=1202 y=8 on all pages, sample
  panel x=827 beside search x=120 same y, network=__all +
  broad checked, pill position static. Dashboard/research
  redirect to home locally (Clerk unconfigured) — signed-in/admin
  live state remains unproven here, as in VERIFY-PREVIEW sev3-1.
