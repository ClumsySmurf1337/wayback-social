# Bootstrap 5.3.9 + TailAdmin — component choices (2026-12-14)

John: patterns-only was not enough; use the actual elements.

## Chosen: Bootstrap all the way, TailAdmin layout only
- **Bootstrap 5.3.9 vendored** (`web/vendor/bootstrap/bootstrap.min.css`
  + `bootstrap.bundle.min.js`, MIT licence alongside), loaded on every
  page/guide before `site.css`. No CDN (CSP `style-src 'self'`).
- Markup uses real Bootstrap: `navbar navbar-expand-lg` + toggler +
  `collapse` (`data-bs-toggle/target`), `navbar-brand`, `nav-pills`
  nav-links, `card shadow-sm`, `btn btn-primary/btn-outline-*`,
  `badge rounded-pill`, `form-control/form-select/form-check-input/
  form-label`, `table table-hover align-middle` in `table-responsive`,
  `alert alert-info/warning`, `progress` + striped animated
  `progress-bar`, `accordion` (homepage pricing/account, data-bs-parent),
  `list-group` (guides), `pagination` (dashboard history), `btn-group`
  (pricing period), grid `row g-3`/`col-md-6` (search form), utilities.
- Theming via Bootstrap CSS variables (`--bs-body-bg/color`,
  `--bs-primary`, `--bs-link-color`, card/navbar/nav-pills/form/table/
  alert/accordion/list-group/pagination vars) mapped onto the 5 brand
  token sets: apex light indigo; app navy/teal, verify ocean, osint
  plum, legal graphite/amber (dark). One component set, five themes.
- JS-generated markup converted too: pricing plan cards/badges/buttons,
  auth signed-in badge/buttons, diff verdict badges, batch/modes tables,
  packs download buttons.

## TailAdmin where cleaner
TailAdmin free React (MIT) is a React/Tailwind admin template; adopting
its stack would mean a framework rewrite for a vanilla multi-brand site.
Its clearly-cleaner piece is the **dashboard shell**: fixed left sidebar
(wordmark, vertical nav-pills, sign-in, operator note) + content column
on desktop; sticky topbar with Bootstrap collapse on mobile; KPI stat
tiles on dashboard/sample. That layout is implemented with Bootstrap
navbar/collapse components — no TailAdmin code/assets copied.

## Per-component verdict
| Component | Source | Why |
|---|---|---|
| Nav/sidebar shell | TailAdmin layout, Bootstrap navbar | admin feel + real collapse JS |
| Cards/KPI tiles | TailAdmin density, Bootstrap card | clean, themed via vars |
| Buttons/badges/forms/tables/alerts/progress/accordion/list-group/pagination/modal dialogs | Bootstrap 5.3.9 | complete, accessible, data-bs driven |
| Pricing cards | Bootstrap card + badge + btn | consistent with forms/nav |

Asset version `20261214r`. Screenshots: desktop+mobile, all main pages
+ all 5 brands (local Playwright, no horizontal overflow).

## Bootstrap 6.0.0-alpha.2 evaluated — staying on 5.3.9 stable
npm: `latest` = 5.3.9, `next` = 6.0.0-alpha.2 (alpha, API/class churn
risk, demos are starter/Sass/ESM/color-modes/icons/bundler templates).
Production money/auth site: pin stable 5.3.9 vendored exact; revisit 6
at beta/stable, demos as templates then. No alpha in prod.

## Demo-grade element pass (asset 20261214r, John screenshot)
Element-by-element vs Bootstrap 5.3.9 demos / Bootstrap 6 alpha demos /
TailAdmin: toggler 40px right (was huge, left), hero once (h1 = brand
hero line, nav keeps wordmark, card = "Search the archive"), meta-row
consistent small buttons + rectangular badge, nav-pills tabs full-width
compact, proper form-check (box left, label wraps beside), Bootstrap
grid restored (.row legacy override removed), type 15px/h1 26-34px,
spacing rhythm 8/12/16/20, pricing toggle equal segments. Screenshots
mobile+desktop all pages + 5 brands, zero overflow (local).

## No login flash + element pass (asset 20261214r)
Dashboard/research flashed the sign-in screen for ~1s on swap:
guest sections shipped visible and applyAuthGate showed them while
Clerk was still loading; dashboard shipped static Sign in buttons.
Fix: `web/auth-hint.js` stamps last-known hint pre-paint, auth-ui
stamps confirmed `data-auth-state`, guest UI only on confirmed
signed-out, account UI only signed-in, Bootstrap placeholder-glow
skeletons in between, nav button invisible until label is known.
Element pass from audit: `data-bs-theme` dark for dark brands +
per-brand `--bs-primary-rgb`, native dialog (not modal classes),
research Bootstrap grid columns, pricing badge/toggle, table scroll
containment, TailAdmin sidebar active tint + sign-in pinned bottom.
Screenshots `archive/docs-cleanup-2026-12-15/screenshots-20261214-middle.tar.gz (ui-screenshots-20261214r/)` (28, zero overflow);
local dashboard shot shows guest card only because Clerk is
unreachable in dev (unconfigured = confirmed state, not a flash) —
loading-state proof: hint=in, state=loading, skeleton shown, no
Sign in button visible, nav "My account".

## Dashboard landing, tailored (asset 20261214s)
John: dashboard like demo.tailadmin.com, shadcn create preset as
reference, tailored to ArchiveCheck — not demo content.
- TailAdmin demo mapped to real data: sidebar (now with icons) +
  topbar title/quick actions (New search/Research/Upgrade), KPI
  cards (searches, captures cap, text fetches, evidence, seats —
  label/number/sub, tabular nums), Statistics area chart (real
  local history), Evidence target card (real used/included bar),
  Recent searches table, account/billing/packs cards below.
- shadcn evaluated as its own system: React + Tailwind + Radix/
  Base UI, copy-paste registry, semantic CSS-var tokens, blocks
  (dashboard-01 sidebar+chart+table). Adopting it = framework
  rewrite of a vanilla multi-brand site — not justified. Adopted
  its design language instead: semantic tokens (already brand
  vars), single radius scale, subtle border + ring focus, muted
  foreground hierarchy, skeleton loading, card-head title+desc.
  The create preset page itself returned no readable content to
  the fetcher, so no preset values were copied.
- Bootstrap 5.3.9 remains the component layer (navbar/collapse,
  cards, buttons, badges, forms, tables, progress, placeholder).
