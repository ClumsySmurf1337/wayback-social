> SUPERSEDED? (2026-12-15 docs hygiene): likely overtaken by later canon/events — verify before use, do not treat as current. See README.md index.

# Remaining open issues — 2026-12-12 evening audit

Closed 2026-12-12: 15 done-with-evidence (#33,32,29,27,26,25,24,23,
22,20,18,15,13,12,11). Still open (13): #34 live $0.50 (John card),
#31 MemGator timer, #30 clumsysmurf34 invite (John), #28 sales tax
(John), #14 weekly SEO (script built; run + Analytics), #10 GSC/Bing
(John clicks) + posting, #8 sources/YouTube parked, #6 Clerk (close
after prod sign-up pass), #5 R2 secrets (John paste), #4/#3 Paddle
(John keep/drop), #2 domain (John), #1 rename (John).

Code-only gaps fixed locally 2026-12-12 evening (not pushed):
- FREE_LIMIT 25 -> 10 in web/config.js, pinned to pricing.yaml by
  tests/test_pricing_sync.py::test_free_limit_matches_pricing_yaml.
- E2E signed-in fixture: tests/e2e/conftest.py `signed_in_page`
  (stubbed Clerk, local-only) + dashboard signed-in test; also fixed
  goto_dashboard waiting for a hidden #tier-badge.
- @pillowmint: documented in coverage-audit — free 2y window
  excludes 2013-2016 captures by design, not a pattern bug.
- STRIPE_PRICE_IDS sandbox typo + Pro checkout "one-time" copy:
  documented with exact fixes in docs/stripe-webhook.md (env/Stripe
  dashboard actions, not code).
