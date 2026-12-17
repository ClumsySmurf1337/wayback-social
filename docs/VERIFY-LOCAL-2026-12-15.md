# ArchiveCheck — independent LOCAL verification (2026-12-15)

Verifier: independent subagent, not the builder. Scope as assigned:
local fixes only — `docs/ui-mockups-20261215-v5/VERIFY-PREVIEW.md`
sev2-1..6 + sev1-1 (builder: `docs/preview-verifier-fixes-2026-12-15.md`)
and feature-gap §2 sev3 1–3 (builder: `docs/sev3-fixes-2026-12-15.md`,
audit: `docs/feature-gap-audit-2026-12-15.md`). Method: read all four
docs, viewed `docs/ui-screenshots-v5-fix-20261215/` (50 PNGs; read
home/pricing/sample at 1440, home/pricing at 320, home 768, home-320
page end) + `docs/shots-sev3-20261215/` harness shots, re-ran tests
spot, grepped source for every builder claim. Nothing fixed.

## Verdict: SIGN (local scope only) — sev4=0, sev3=0, sev2=2, sev1=3

The local signed-out UI fixes and the three sev3 features are real in
code, wired to web callers, and test-green as re-run here. This signs
**local** only. It does **not** sign push, preview deploy, signed-in/
admin live state, or marketing — each unproven below, distinctly.
Carried audit debt (sev2=17, sev1=5 in feature-gap §3/§4, incl.
JSONL/HTML Pro export claim still on the pricing card) is untouched
by these batches and still blocks marketing sign-off; not re-counted
in the sev2=2 above, which covers only this scope's residuals.

## Preview-verifier fixes — verified locally

- sev2-1/2 desktop shell + home panel: PASS. Home/pricing/sample
  1440 show v5 top header (brand left, nav inline, Sign in + Get
  started top-right); sample-result panel beside search, labelled
  "Illustrative — not a live result", one verified @jack row + marked
  example rows, no invented counts. Source: `web/v5.css` ≥992px
  signed-out header + 7fr/5fr `.home-main` grid. 320/768 keep top
  Sign in/Get started. Exactly one "Get started" per main page
  (grep, 8 pages). Residual: accent still indigo `#454cd0`, mockup
  green — sev2-1 below.
- sev2-3 all-networks default: PASS. Screenshots 320/768/1440 show
  "All 14 networks" selected, broad checkbox checked;
  `web/index.html:82` `id="broad" checked`.
- sev2-4 staging pill: PASS. Home-320 page end shows "Brand preview
  (staging)" in-flow below footer, covering nothing;
  `web/v5.css:97` `position:static` (later rule overrides fixed).
- sev2-5 hiring/FCRA pricing: PASS as scoped — Pro blurb now
  "catfish, brand, research" (`web/pricing-ui.js:63`, visible in
  pricing-1440). Residual hiring preset: sev2-2 below.
- sev2-6 sample overclaim: PASS. Header/meta now "one verified
  capture in an illustrative layout, nothing invented"; grep finds
  no "fully unlocked" / "Exactly what a report" in `web/`.
- sev1-1 admin label: PASS in source — `web/dashboard.html:397`
  "captures per search — admin, not capped" for admin, "(cap)" only
  for capped plans. Not seen rendered (no signed-in shot exists).
- Overflow/assets: all 50 PNG widths exactly match nominal viewport
  (320/390/768/1024/1440); asset `20261215g` in 20 web files, no
  `20261215f` left in `web/`/`functions/`. No upstream names in
  visible copy on home/pricing/sample/trust (script filenames only).

## Sev3 features (§2.1–2.3) — verified locally

- Replay-text + credits spend: PASS in code. `POST /api/replay-text`
  + `_lib/replay-text.js` exist; web caller `web/replay-text-ui.js`
  loaded on index, per-row + bulk "Fetch text" visible in harness
  shots (desktop + mobile). Charge/402/no-text-no-charge/admin
  covered by re-run tests (below).
- Cloud pack upload: PASS in code. `web/cloud-pack.js` loaded on
  index + research; "Save pack to cloud" + quota/10MB/retention note
  visible in harness shots; declare→PUT flow test-covered.
- Studio seats: PASS in code. `functions/_lib/seats.js`,
  `/api/seats`, `web/seats-ui.js` on dashboard, migration 0014;
  invite→member Studio→revoke, seat cap, owner-lapse test-covered.
  Harness shot shows only signed-out "Sign in to manage Studio
  seats" — invite/list/revoke UI not visually proven.

## Tests re-run by verifier (spot, not full CI)

- `node --test functions/api/sev3-features.test.mjs` — 7/7 pass.
- `node web/sev3-ui.test.js` — 6/6 pass.
- `.venv/bin/python -m pytest tests/ -q --ignore=tests/e2e` —
  297 passed (matches builder). Full CI node list not re-run here.

## Findings (this scope)

sev2 (fix / John's explicit accept):
1. Accent indigo vs v5 mockup green (VERIFY-PREVIEW sev2-2c).
   Builder parked brand tokens; still the visible v5 delta John
   accepts or rejects. Shell/panel parts of sev2-2 are fixed.
2. "Hiring screen" preset still offered (`web/presets-ui.js:27`,
   loaded on index + research) while trust/terms prohibit
   employment/FCRA use. Preset carries an FCRA warning, and the
   pricing blurb is fixed, but the product still markets a hiring
   workflow by name. Rename/remove or John accepts with warning.

sev1:
1. Local home shots show "Sign-in couldn't load — free search still
   works" (Clerk unconfigured locally). Honest state, but no clean
   signed-out or signed-in shell is proven by these shots.
2. Dashboard/research screenshots are byte-identical to home at
   320/1440 (md5 match — redirect). Signed-in landing, bottom nav,
   compact account bar, admin Unlimited: zero visual evidence.
3. Auth-loading "Get started before Sign in resolves" (carried
   sev1-4) not independently observed; 404 mostly-empty carried.

## Unproven — stated distinctly, none assumed

- **Push: UNPROVEN.** Local tree is not a git checkout; no commit
  observed. Nothing here proves these fixes are committed/pushed
  to develop.
- **Preview: UNPROVEN.** Asset `20261215g` and the new shell/panel
  were not observed on develop.deletedproof.pages.dev in this pass
  (no live browser). VERIFY-PREVIEW sev3-1 stands for preview.
- **Signed-in/admin: UNPROVEN.** No signed-in account used; Clerk/
  D1/R2 live flows, seat invite email delivery, real-capture text
  extraction rate, and admin rendering all remain live-browser/
  preview proofs owed. Local ≠ preview ≠ signed-in.

## Sign-off scope

SIGN local: preview-verifier sev2/sev1 fixes (minus sev2 residuals
above) and sev3 §2.1–2.3 features in code + spot tests. DO NOT
SIGN, on this evidence: push state, preview deploy, signed-in/
admin, or marketing (carried audit sev2/sev1 + money/browser gates
still stand). Next proof owed: push to develop, then live-browser
preview pass signed in as admin + one Studio seat invite/revoke +
one credit-spend fetch, asset `20261215g` confirmed in network.
