# Track A — search fixes #113–#117 (2026-12-15, local only)

State: built-local + verified-local. NOT pushed (push 403 / no
partial pushes), issues NOT closed (local ≠ live). Ownership:
search files only. Tier: standard (foundation workflow).

Intent / underlying job: search behaviour matches the
all-sources × 14-networks model and its copy, with honest
didn't-answer / unknown / clamped states — no silent
single-source, conditional-source, or out-of-range results.

State matrix covered: single/broad/batch/diff/keyword ×
free/Starter+/Pro × source answered/didn't-answer ×
in-range/out-of-range/clamped × live/deleted/unknown/unchecked.

## Inventory / research trace

Sources: GH issues #113–#117 (titles/bodies via
`docs/issues-ready-2026-12-15.md` payloads 5–9; MCP `issue_read`
returns no body), `docs/feature-gap-audit-2026-12-15.md` §3.2–3.6,
code: `web/{batch,diff,modes,console,arquivo,extra-sources,
results-tabs,render-rows}.js`, `functions/api/{arquivo,live-posts}.js`.
External: Arquivo.pt API docs (textsearch `from`/`to`/`offset`/
`maxItems`≤500; `to` completes to start-of-period, so end-of-day
`YYYYMMDD235959` includes the whole day).

- APPLIED: upstream date params + bounded offset paging for
  keyword (official API), instead of post-maxItems filtering.
- APPLIED: reuse single-search source set for batch/diff via one
  collector (`modes.js collectSourceRows`) — no second orchestration.
- APPLIED: unconditional broad fallbacks inside existing 90s
  per-network deadline (cost bounded by deadline, not by cap).
- REJECTED: restricting keyword to 14 networks — keyword is
  deliberately network-agnostic (John 2026-12-14); instead scope
  is stated in the status line (any site; handle = URL match).
- REJECTED: new shared JS file — would need HTML script tags
  (UI-track ownership); collector lives in existing `modes.js`.
- DEFERRED: broad full-list export (samples-only is now labelled;
  single-network search is the full-list path). Batch date inputs
  (no inputs in research.html; collector accepts from/to).

## Fixes

- #113 Batch + diff run all sources (primary + full-text + social
  + broad-crawl + live where published), merged/deduped,
  per-target/per-run "N of M index parts answered" (no upstream
  names in UI), per-row source carried into snapshots, downloads,
  saved rows and evidence packs. Diff cap (newest 100) stated.
- #114 Broad fallbacks + live run unconditionally; status states
  "up to N captures per network; newest 3 per network shown —
  downloads contain those shown samples only"; tier badge says
  per-network cap.
- #115 Keyword: `from`/`to` sent upstream (server + direct
  client), page size widened (≤500), server pages with `offset`
  (≤4 pages) until limit usable rows; scope/handle-match labelled.
- #116 Live rows filtered by from/to client (extra-sources,
  console addRow, broad add, collector) and server
  (`/api/live-posts` + free clamp). Free clamp surfaced in status
  (single/broad/diff) + date-note; range ending before floor
  explains instead of fake-empty. Archived rows filter on typed
  range; clamp enforced server-side on every proxy.
- #117 Starter+ main search live-checks newest 25 unique posts;
  Deleted/Live tabs + status cell populate (unknown ≠ deleted,
  generation guard vs newer search). Broad Deleted/Live labelled
  "(not checked)", never 0. Free stays locked.

## Tests (local)

- New: `web/search-fixes-113-117.test.js` 23/23;
  `functions/api/arquivo-keyword.test.mjs` 2/2 (paging + upstream
  dates proven with stubbed fetch).
- All `web/*.test.js` pass (32 files). Functions suite 283/284 —
  1 failure `CAPS match pricing.yaml` from a concurrent track's
  `pricing.yaml` edit during this run, not search files.
- Python: `test_all_networks_sources + test_diff` 14 passed;
  copy/data/v14 33 passed. `web/modes.test.js` parity fixture
  range corrected to include its row (date filter now enforced).

## Severity / left-off

sev4=0 sev3=0 sev2=0 found in this track's local verification
(builder-run; independent verifier + preview/live proof still
owed before closing #113–#117). Residual sev1: broad export is
samples-only (labelled); batch has no date inputs; keyword
paging bounded at 4 pages. Next: integrator pushes whole batch,
preview-verify per issue acceptance, then close with live proof.

VERDICT: DO NOT SIGN sev4=0 sev3=0 STATE: local
