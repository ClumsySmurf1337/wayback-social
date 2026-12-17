# Signed-in screens + behavior evidence — 2026-12-17 (issue #138 gap)

## What this is / is not

- **Is:** local dev-server (real `web/` files + real brand middleware via
  `X-Test-Host`) with stubbed Clerk signed-in admin user + mocked account
  APIs — the established `tests/e2e` `signed_in_page` pattern. Proves
  signed-in UI states and local behavior of this build, all 6 brand
  variants (apex/app/verify/osint/legal/preview).
- **Is not:** live sign-in with John's real account on prod/preview hosts.
  That still needs the parent live-browser step (sign-in completion is
  #110). Screenshots alone establish none of the behavior below; each
  behavior claim comes from the scripted check named next to it.
- Capture: `capture_behavior.py`; raw results: `evidence.json`;
  39/39 captures ok (6 hosts × dashboard/home/pricing signed-in ×
  desktop 1280×900 + mobile 390×844, plus 3 search-state shots).
  Dashboard shows Admin · Unlimited, billing card, packs list
  (1 mocked pack), seats copy, history — all hosts, both viewports.

## Keyboard (scripted Tab walk, apex desktop, first 25 stops)

- Dashboard/home/pricing: skip-to-main-content first, then brand/nav,
  then page controls in visual order; focus visible on 25/25, 24/24,
  25/25 stops (outline or shadow computed style).
- Not established: full-page tab order beyond 25 stops, modal focus
  trap/Escape (Clerk modal not loaded in stub env), touch/zoom.

## Screen-reader semantics (DOM checks, not a screen reader, not axe)

- All 3 pages: `lang=en`, one h1, header/nav/main/footer landmarks,
  0 buttons/links without accessible name, 0 imgs without alt,
  0 focusable elements inside `aria-hidden`, 0 positive tabindex.
- **Finding (sev2):** home search date inputs (From/To) have no
  associated label/aria-label — 2 inputs without label.
- Not established: actual NVDA/VoiceOver announcement order/quality,
  color contrast ratios, 200% zoom reflow.

## Runtime (scripted, mocked APIs)

- Dashboard signed-in: account status, Admin · Unlimited badge,
  billing visible, packs list renders mocked pack with Download/Delete.
- Search loading: status announces progress ("checking LinkedIn —
  4/14 networks done"), Search button disabled during run.
- Search empty/error (mocked): both end "Live search didn't complete —
  the archive didn't answer in time. No results are shown, because
  none were returned." Button re-enabled. Empty and upstream-error are
  **not distinguished** in this mocked path — honest no-results, but
  distinct-state wording owed live (#117 family).
- Sign-out click in stub env did **not** complete (internal Clerk
  object is not the stub; state stayed signed-in). Not claimed as a
  prod bug; live sign-out→signed-in cycle still owed (#110).
