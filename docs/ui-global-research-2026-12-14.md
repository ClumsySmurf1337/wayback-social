# Global 2026 UI/UX audit — ArchiveCheck (2026-12-14)

Sources checked: TailAdmin demo + free React repo, Bootstrap 5.3.9
docs/repo + 6.0 alpha install/demos, shadcn create/components/blocks
(preset page unreadable to fetcher; system evaluated via docs/search:
React+Tailwind+Radix/Base, semantic tokens, dashboard-01 block),
2026 SaaS trend research (Linear/Stripe/Vercel calm density, quiet
chrome, 1px borders, one accent, token themes, no-flash dark,
tables first, recent activity), Material 3 / Apple HIG (44px targets,
reduced motion, hierarchy), Figma/Dribbble/Behance patterns via
trend roundups (bento KPI grid, sidebar+topbar, skeleton loading).

## Verdict per system
- Bootstrap 5.3.9: component layer (vendored, real markup). 6 alpha: no.
- TailAdmin: dashboard shell/KPI/statistics/target/table layout, tailored.
- shadcn: design language only (semantic tokens, radius, ring focus,
  muted hierarchy, skeleton) — React rewrite not justified.
- Linear/Stripe/Vercel: calm density, quiet chrome, one accent,
  tables/recent activity, token themes across 5 brands.
- Material 3/HIG: 44px targets, reduced-motion, clear hierarchy.

## Page-by-page vs best
- Search: hero once, segmented tabs, Bootstrap form, meta row. OK.
- Dashboard: sidebar groups+icons, topbar quick actions, breadcrumb,
  KPI bento, statistics chart, evidence target, recent table. OK.
- Pricing: period segmented control, plan cards, featured badge. OK.
- Research: gated skeleton (no login flash), tabs, grid forms. OK.
- Sample/guides/trust/legal: same shell/footer/cards. OK.
- Footer: ONE identical component every page/host (test-enforced);
  page notes (sample date, guide updated) moved out of footer.
- Auth: pre-paint hint + confirmed-state gate + skeletons; logged-in
  users never see sign-in UI on any page/host; My account -> dashboard.
- Mobile: topbar + bottom nav (Search/Dashboard/Pricing/Research).
