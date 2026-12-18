# Track C evaluation — test coverage / CI wiring / cleanliness / edge matrix

Date: 2026-12-17 (audit snapshot ~19:16–19:20 EST; Tracks A/B were editing
concurrently, so counts/failures below are a moving snapshot — re-run after
they land). Scope: read-only evaluation + new `quality_20261217_` tests only.
No prod code, no `.github/workflows`, no push/merge/deploy. Local ≠ live;
unknown ≠ 0 (no coverage tool is installed, so line coverage is *unknown*,
not zero).

## Verdict

Test volume is high, CI wiring is the weak point: roughly **one third of
JS/MJS suites never run in CI**, the Playwright e2e suite never runs in CI,
and CI's sequential fail-fast steps mask everything after the first failure
(consistent with the known PR #143 remote failure vs local 49/49 — local
runs everything, CI stops early and the matrix cancels sibling jobs).
All unwired suites pass locally today, so wiring them is low-risk.

Severity tally (Track C findings): **sev1=0, sev2=2, sev3=6, sev4=8.**
sev1 = prod/data broken, sev2 = merge-gate blind/blocked, sev3 = important
gap or wrong-behaviour risk, sev4 = polish/characterization.

## Inventory (denominators)

| Suite | Files | Tests | In CI? |
|---|---:|---:|---|
| Python unit `tests/test_*.py` | 38 | 291 `def test_` (301 collected w/ parametrize) | yes, `pytest tests/ -q` |
| Python e2e `tests/e2e/test_*.py` | 17 | 107 `def test_` | **no** — Playwright not installed in CI; `tests/e2e/conftest.py` skips the whole dir at collection |
| JS `web/*.test.js` | 31 (+1 Track B added mid-audit) | check-count style | 23 of 31 |
| MJS `functions/**/*.test.mjs` | 35 | node:test + script style | 22 of 35 |
| MJS `tests/test_paddle_webhook.mjs` | 1 | 10 | **no** (not `*.test.mjs`, not in ci.yml, pytest ignores it) |
| **Total JS/MJS suites** | **67** | — | **45 wired, 22 unwired (33%)** |
| New Track C `tests/quality_20261217_*` | 3 | 33 (16+7+10) | not yet — see wiring step |

No `package.json`, no coverage config/tool (`coverage` not in `.venv`),
no lint/typecheck step. Prod code: 155 files / 28,628 lines
(`functions/`+`web/`+`wayback_social/`, excl. vendor/tests/harnesses);
48 of 96 prod JS modules in `functions/_lib`+`functions/api`+`web` have no
sibling test file (16/25, 11/25, 21/46) — many are covered indirectly by
endpoint/audit suites, so this is a denominator, not a coverage claim.

## CI wiring (`.github/workflows/ci.yml`, read-only)

50 `run:` steps: install, pytest, 45 hand-enumerated node suites,
`sync_brands.py --check`, `sync_config.py` (check-only), CLI smoke.
All 45 referenced files exist. Problems, prioritized:

1. **sev2 — 22/67 JS/MJS suites unwired**, including high-value ones:
   `functions/_lib/brand-registry.test.mjs`, `broad-gate`, `admin-ops`,
   `alert-email`, `resend-check`, `stripe-proof`,
   `functions/api/clerk-webhook`, `snapshot`, `tiers-audit`,
   `extra-sources`, `arquivo-keyword`, `packs-delete`, `packs-list`,
   `web/state`, `handle-filter`, `evidence-pack`, `packs-ui`, `pricing-ui`,
   `results-tabs`, `runtime-config`, `search-fixes-113-117`,
   `tests/test_paddle_webhook.mjs`. Every one passes locally
   (`node --test <file>`, verified 21/21 + paddle 10/10). Hand-enumeration
   guarantees recurrence: Track B's new `web/trackb-frontend.test.js`
   (added during this audit) is already unwired, as are the new
   `quality_20261217_` suites. Fix = discover, don't enumerate.
2. **sev2 — ci.yml itself is unpushable** (known: GitHub App lacks
   workflows permission), so the gate cannot be repaired by agents;
   John's step (grant Workflows read/write or push ci.yml himself) gates
   every wiring fix below.
3. **sev3 — fail-fast masking**: one job, 45 sequential node steps; first
   failure skips the rest. Matrix `fail-fast` defaults true, so one Python
   version failure cancels the other three. A red CI therefore reports a
   prefix of failures, not the set — re-runs needed per fix.
4. **sev3 — e2e never in CI** (107 tests, above) and no coverage gate.
5. **sev4 — waste/fragility**: node suites re-run identically in all 4
   Python matrix jobs; no pip cache, no `concurrency` cancel, no
   `timeout-minutes`, actions pinned by major tag not SHA, no explicit
   `permissions:` block.

Recommended ci.yml change (one step, parent/John to push):

```yaml
      - run: python scripts/quality_20261217_run.py --all
```

That runs the 3 new quality suites + every currently-unwired JS/MJS suite
(discovered, so future suites are covered automatically). Longer term:
split node into its own job, `fail-fast: false`, add Playwright e2e job
against the dev server, add coverage with a floor.

## Baseline runs (local, during concurrent A/B edits)

- `pytest tests/ -q`: first run 300 passed / 1 failed / 1 skipped
  (`test_seo_weekly` default base now archivecheck, test expects
  deletedproof); re-run minutes later 298 / 3 / 1 (asset-version string
  tests `test_csp`, `test_v5_ui_20261215` vs `v5.css?v=20261217b→c` bump).
  **sev3: version-string assertions are brittle** — they fail on every
  cache-bust bump and say nothing about behaviour; assert the pattern
  (`v5.css?v=\d{8}[a-z]`) and cross-file consistency instead. Owners:
  Tracks A/B; do not merge to main on a red snapshot — re-run when quiet.
- Wired node suites: 40/45 pass on first pass, the 5 failures
  (`osint-tools`, `arquivo`, `arquivo-evidence`, `ghostarchive`,
  `commoncrawl`) all passed on immediate re-run — mid-edit transients,
  not filed as bugs.
- Unwired node suites: 21/21 pass. New quality suites: 33/33 pass.
  `scripts/quality_20261217_run.py --all`: exit 0 (27 suite commands).

## Code cleanliness hotspots

26 prod files >300 lines, 6 >500, 0 >1000 (vendor `flatpickr/dark.css`
795 excluded). Over the ~300 target / 500 hard cap:

| Lines | File | Note |
|---:|---|---|
| 727 | `web/site.css` | split by component |
| 699 | `functions/api/stripe-webhook.js` | money path — split by event type first |
| 658 | `web/console.js` | search orchestration |
| 603 | `web/modes.js` | |
| 595 | `web/branding.js` | partly generated data |
| 501 | `web/auth-ui.js` | auth — split carefully |
| 489/479/406/393 | `web/dashboard.html`, `functions/_lib/subscription.js`, `web/dashboard-server.js`, `web/results-tabs.js` | watch list |

Duplication (identical ≥40-char lines in ≥3 prod files: 249 distinct):
nav/footer/sidebar HTML copied into 21 pages (brand wordmark hard-coded
`Archive<span>Check</span>` in static HTML, swapped at runtime — drift
risk), `module.exports` boilerplate in 28 web files, `onRequest` +
rate-limit import in 21–28 function files. No TODO/FIXME/XXX/debugger in
prod; `console.log` only in scripts. **sev3** for the >500 money/auth
files, **sev4** for the rest.

## Edge-case matrix

Dimensions: hosts 12 (5 prod brand hosts, 4 legacy, preview pages.dev,
localhost, unknown/spoof) × auth 7 (anonymous, Clerk-free, Clerk-paid,
licence-valid, licence-invalid/suspended, admin grant, suspended account)
× tier 6 (free, starter, pro, studio, bundle=studio, pass/seat-raised) ×
search-state 8 (empty input, results, zero results, partial source
failure, all-fail/timeout, locked broad, 429, Turnstile fail) = 4,032
cells. Full cross-product is neither feasible nor needed; coverage is
sampled. Brand map verified in new tests: archivecheck=ArchiveCheck,
deletedproof=DeletedProof, handlehistory=HandleHistory,
posttrace=PostTrace, pastproof=PastProof, preview=ArchiveCheck.

Covered well (existing suites): host→brand incl. legacy/preview override;
tier caps/gates/clamps; licence invalid/suspended → free+flag; broad
locked count-only; partial-source ("didn't answer" ≠ zero) for
arquivo/ghostarchive/commoncrawl; rate-limit buckets; passes/seats/
suspension; Stripe webhook families; handle prefix-bleed.

Uncovered / thin (prioritized):

1. Signed-in × each of the 5 brand hosts live (Clerk allowed-subdomains),
   auth-loading ≠ signed-out per host, sign-out→sign-in cycle — known
   open gate, no automated cover.
2. Stale D1 `site_brands` apex row × each host (known root cause) —
   `brand-registry` suite exists but is **unwired** (sev2 above).
3. `past_due` grace boundary, pass expiry exact-second, seat-owner
   downgrade mid-session — logic tested in pieces, boundaries thin.
4. Combined states: 429 mid-broad-search (partial networks), Turnstile
   fail × paid tier, locked-broad × free date-clamp together.
5. Preview `?brand=` override × signed-in session.

## Bugs/gaps found by probing (characterization tests added)

- **sev3** `wayback_social/networks.py:detect_network` substring-matches
  hostnames anywhere in the URL: `notx.com`, `x.com.evil.com`, and
  `example.com/?next=instagram.com/jack` all misdetect. Fix: parse
  hostname, suffix-match. (CLI URL mode; web has its own parser.)
- **sev3 design** `tierGate`/`tierAtLeast` fail open on unknown
  feature/min-tier (typo = ungated paid feature).
- **sev4** `resolveBrand("deletedproof.northforgelabs.dev.")` → apex
  (trailing-dot FQDN, wrong brand); `validateBrand` accepts favicon
  `/../../etc/passwd`; `clampLimit("0x10")` = 16; `normalizeTier` doesn't
  trim; free date floor on leap day rolls to Mar 1; Python `cap_limit`
  passes negative limits; `summarise` gives unknown verdicts their own
  key instead of folding into `unknown`.

## Added (owned files only)

- `tests/quality_20261217_edge_matrix.test.mjs` — 16 tests: host matrix
  (5 prod/4 legacy/www/case/port/spoof/preview), brand merge/validate
  injection gates, tier boundaries, clamp/date/CORS/cache, rate-limit
  bucket hashing, broad-gate locked states.
- `tests/quality_20261217_handle_state.test.mjs` — 7 tests: handle
  validation boundaries/injection, mastodon/bluesky forms, prefix-bleed
  rejection across 12 networks, host spoofs, `filterBySource` alignment.
- `tests/quality_20261217_python_edges.py` — 10 tests: 14-network
  registry, detect_network (+ known-gap characterization), plan caps
  monotonic/defensive-copy, cap boundaries, diff/summarise semantics.
- `scripts/quality_20261217_run.py` — runner + `--unwired` audit +
  `--all` (quality + all CI-unwired suites). Falls back to `.venv` python.
- This doc.

All pure logic, no network/secrets. Note the `quality_` prefix means
`pytest tests/` and ci.yml enumeration do **not** discover these files —
that is the same wiring trap documented above; the runner + one CI step
closes it. Characterization assertions for known gaps are labelled
`KNOWN GAP` in-file so a fix flips them deliberately.
