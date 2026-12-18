# Track B frontend bug hunt — 2026-12-17

Scope: `web/` frontend + web tests only. No push/merge/deploy.
Local ≠ live; UI acceptance (#111) remains John's.

## Baseline
31 web test files: 26 pass, 5 fail — all 5 were stale snapshot-host
expectations (`deletedproof…/api/snapshot`) after archivecheck became
the main host. Updated expectations to archivecheck in
arquivo-evidence, arquivo, commoncrawl, ghostarchive, osint-tools tests.

## Bugs fixed
- **sev2 XSS href**: batch/diff/evidence-report inserted upstream URLs
  into `href` escaped but scheme-unchecked (`javascript:` clickable).
  Added `safeHref` (batch.js, reused by diff.js) / `safeEvidenceHref`;
  non-http(s) → `#`.
- **sev2 XSS timestamp**: `fmtTs` inserted raw upstream timestamp slices
  into innerHTML. Now formats only `/^\d{12}/`, else escaped text.
  Same guard for render-rows date cell (invalid ts → "no date").
- **sev2 date inputs unlabeled**: flatpickr hides the labelled original
  and shows an unlabelled alt input. Alt input now gets
  `aria-label="From/To date"`, original `aria-hidden` + `tabindex=-1`.
  Also invalid typed dates (20230230, month 13, non-leap Feb 29) no
  longer roll over to a different day; `initDatePickers` no longer
  throws if console.js (`$`) failed to load.
- **sev2 auth shell**: nav "My account" kept the signed-out click
  handler (preventDefault + reopen sign-in) after in-page sign-in.
  Handler cleared when signed in. Clerk fallback brand (no branding.js)
  was DeletedProof; now ArchiveCheck (main/preview). Per-host brand
  titles unchanged.
- **sev2/3 search states conflated**: empty result + didn't-answer
  sources said "No captures found" — now "Couldn't confirm any
  captures … not a confirmed empty result. Retry". Stopped and clean
  empty remain distinct. `live_verdict:"unknown"` was labelled
  "not checked live" — now "Live check unknown — not counted as deleted".
- **sev3 CSV formula injection**: csvCell (batch/citations/evidence),
  csvCellDiff, and console.js CSV now prefix `'` on leading `= + - @ \t \r`.
- **sev3 dialog a11y**: `#dlg` gets `aria-labelledby="dlgTitle"`,
  `#auth-modal` gets `aria-label="Sign in"` (index/pricing/research).

## Checked, no change needed
- Brand/host map incl. legacy app/verify/osint/legal → same brands,
  preview/pages.dev/unknown → ArchiveCheck, `?brand=` ignored on prod.
- Auth-loading ≠ signed-out (skeleton + gate), sign-out race guard
  (signingOut suppresses gate navigation) intact.
- Admin copy: uncapped, no upgrade copy in credits/dashboard UI.
- Upstream names: none in visible UI text (only code/comments/option
  values/script filenames).
- Responsive static: table-responsive scroll, dialog `calc(100vw-32px)`
  cap, img/svg/video max-width, nav/tab overflow-x auto. (Static only —
  no live/browser proof in this track.)

## Asset version
`20261217b` → `20261217c` on all 162 references across 10 HTML files
(web/*.html + web/guides/index.html); test asserts a single version.

## Tests
New `web/trackb-frontend.test.js` — 74 checks (date parse/rollover,
XSS/CSV escaping, evidence report, verdict/date/search-state wording
via vm, auth nav transition, brand map, static labels/dialogs/asset/
overflow guards). Exports added for testability: batch
`safeHref/csvCell/esc`, evidence-pack `reportHtml/recordsCsv`.

Full web suite: **32/32 test files pass, 1069 PASS lines**
(assert-style suites emit no PASS lines), 0 failures.
Command: `for f in web/*.test.js; do node "$f"; done`

## Remaining / not proven here
- Live browser states (sign-in/out cycle, flatpickr alt label in a real
  screen reader, 320px reflow) — parent/live verification.
- #111 UI acceptance is John's; nothing here claims it.
- authError() still replaces #auth-area content (buttons gone until
  refresh) — message is visible, retry needs refresh; left as-is to
  avoid shell churn pre-merge, flagged sev3.
