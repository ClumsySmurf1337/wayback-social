# ArchiveCheck v5 — integrator build left-off (2026-12-15)

State wording: built-local + verified-local; preview verification is
recorded in the integrator report / follow-up update to this file.
NOT prod/main. Parked defaults (develop=preview, Bootstrap design
system, past_due grace, password/MFA) remain NOT confirmed by John.

## Mockup fixes (VERIFY-INDEPENDENT sev2/sev1)
- sev2-1 admin seats cap "5 (Studio)" → "Unlimited" (mockup + real
  dashboard seats tile/badge/pass copy: Admin · Unlimited).
- sev2-2 320 overflow: min-width:0/overflow-wrap guards; re-render
  30 PNGs (6 screens × 320/390/768/1024/1440), scrollWidth check
  ok on all 30 (incl. 1024 results, fixed by stacking coverage rail).
- sev2-3 pricing toggle: all 3 options visible at 320 (flex-equal,
  wraps, no internal scroll) in mockup + site period-toggle.
- sev2-4 dashboard recent-searches swipe hint (mockup + site
  v5-ui.js hints before every wide table, sticky first column).
- sev2-5 coverage names all 14 networks (6 zero-capture rows named;
  didn't-answer rows stay distinct from 0).
- sev2-6 compact signed-in top bar/avatar (mockup dashboard+results;
  site .v5-compact-account, signed-in + <992px only).
- sev2-7 brand-host variants + evidence/account full screens: NOT
  mocked — remains open, John's call (site brand tokens already
  swap per host; evidence/account exist as dashboard sections).
- sev1-1 chart axis labels (mockup y 0/6/12 + dates; site sparkline
  y-axis 0–max caption). sev1-2 Most-popular/RECOMMENDED badge
  inside card. sev1-3 duplicate sample CTA removed (mockup).
  sev1-4 RESEARCH-TRACE sample rows 5→4.
- Extra found while building: branding.js tagged header Sign in /
  Get started links auth-in (hidden signed-out) — excluded; header
  auth now top + one line at 320 on site; tier badge + staging
  brand-preview no longer force 320 page overflow; middleware test
  .sub extractor matched exact class only (pre-existing failure).

## Site build (Bootstrap components, small files)
Existing Bootstrap 5.3.9 navbar/btn/card/badge/table-responsive/
nav-pills/btn-group markup kept; v5 delta is web/v5.css + web/v5-ui.js
(each <300 lines) wired into index/pricing/dashboard/sample, asset
version 20261215e→f on every HTML ref. Brand accent tokens unchanged
(v5 green is mockup accent; design-system default is parked).
Get started added beside Sign in in header (signed-out only).

## Ownership manifest (this batch, integrator-owned)
Mockups/docs: docs/ui-mockups-20261215-v5/{mockups.html,
RESEARCH-TRACE.md,CRITIQUE.md,FLOWS-STATE-COPY.md,
VERIFY-INDEPENDENT.md,README-LEFT-OFF.md,BUILD-LEFT-OFF.md}
(PNG renders are binary — GitHub snapshot connector is UTF-8 only,
so PNGs stay local; same for docs/ui-screenshots-v5-local/*.png.)
Site: web/v5.css, web/v5-ui.js, web/branding.js, web/dashboard-ui.js,
web/{index,pricing,dashboard,sample,404,privacy,research,terms,trust}.html,
web/guides/**/index.html (asset-version bump only outside the four
wired pages). Tests: tests/test_v5_ui_20261215.py, tests/test_csp.py
(asset version), functions/middleware.test.mjs (.sub extractor).

## Validation (local, before push)
pytest tests/ (excl. e2e, needs Playwright venv): 290 passed.
Node: web/*.test.js 27/27 files pass; functions/**/*.test.mjs 31/31
files pass (middleware 2308/2308). sync_pricing --check ok.
Local screenshots home/pricing/dashboard/sample × 320/390/1440:
no page overflow; dashboard signed-out redirects to home locally
(Clerk unconfigured locally — signed-in state not proven local).

## Left-off / gates
Push complete batch to develop only; verify preview deploy truth
(deployed commit/asset marker, not lag assumption) + preview hosts
signed-out as fetchable; signed-in needs John's account/browser.
Independent verifier: builder ≠ verifier — parent must run a fresh
verifier pass; this file is builder-reported. John gates unchanged:
v5 direction accept, parked defaults, Stripe key/live proof, marketing.

## Round 2 visual review (2026-12-15, John resumed mockup→UI)
All pages (home/pricing/dashboard/sample/research/trust/guides/
terms/privacy/404) screenshot-reviewed local at 320/390/768/1024/
1440: no page overflow on any. Dashboard/research redirect home
locally (Clerk unconfigured — signed-in not proven local).
Findings fixed: v5 wiring + Get started extended to every page
(trust/guides/terms/privacy/research/guides/* lacked top sign-up);
404 gained the app-shell nav; staging brand-preview shrunk to a
compact pill so it never covers the task on preview.
Builder-reported: sev4=0 sev3=0; sev2=1 (sev2-7 deferred);
sev1: auth-loading header shows Get started before Sign in resolves.
Preview deploy of 63396f7: build success, deploy stage stuck
active >70 min (Cloudflare-side, df6c1984) — round-2 push triggers
a fresh preview deployment; preview ≠ verified until deploy stage
success + asset marker seen. Prod untouched.
