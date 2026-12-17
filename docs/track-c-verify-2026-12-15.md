# Track C verify — #109/#110/#111/#112/#127/#128/#130 (2026-12-15, local only)

Status/evidence only; GitHub issues are the backlog. No push, no close:
local ≠ preview ≠ live. Tree is not a git checkout; asset `20261215j`
(252 refs in web/functions, no older 20261215x). Docs before: 279 files,
after: 280 (this file; index entry added, nothing deleted).

Intent: verify/fix locally the seven assigned issues, underlying job =
honest per-issue state before push/live proof; John gates stay John's.
Inventory: read FOUNDATION, alias-brand doc, VERIFY-LOCAL, prod-gates,
docs index, live GH issue bodies #109/#110/#111/#112/#127/#128/#130,
brands.json, _headers CSP, auth/presets code; no installs, no keys asked.
Research trace: Clerk CSP + favicon sizing findings APPLIED in
`alias-brand-signin-2026-12-15.md` (mask-icon/browserconfig REJECTED);
this pass re-verified against code/tests, no new external research.
State matrix: hosts×brand, auth-loading≠signed-out≠signed-in,
local≠preview≠live, answered≠pattern-empty≠didn't-answer kept distinct
per issue below (flows: docs/ui-mockups-20261215-v5/FLOWS-STATE-COPY.md).
Verifier: Track C agent, independent of the #109/#112 builders; the one
#128 CLI fix is builder-made here and test-pinned, with no live claim.

## Per issue
- **#109 alias brand (sev3, local-fixed, live owed):** brands.json apex+app
  DeletedProof, verify HandleHistory, osint PostTrace, legal PastProof;
  per-brand ico (16/32/48, no `sizes="any"` anywhere), apple-touch 180,
  icon 192/512, manifest name/short_name per brand — all dimension-checked.
  Middleware 2312/2312 checks, branding + brand-registry tests pass.
  Owed: push (binaries need non-UTF8 route) + live all-host screenshots.
- **#110 sign-in proof (sev3, browser owed parent):** code/CSP verified
  local — `_headers` CSP allows Clerk SDK/UI/Frontend API (dev+prod),
  `*.protect.clerk.com` script/connect/frame, `img.clerk.com`,
  `worker-src blob:`; `telemetry:false`; signOut redirectUrl `/`;
  auth/auth-ui/api-auth tests pass; pytest CSP guards pass. Modal-open
  ≠ signed-in: completion per host still unproven, parent browser.
- **#111 UI acceptance (sev3, John gate):** unchanged, John's call.
- **#112 live-proof sev3 batch (sev3, local-fixed, live owed):**
  replay-text/cloud-pack wired on index (+research cloud), seats-ui on
  dashboard; sev3-features 7/7, seats 6/6, packs-upload 16/16,
  credits-spend 5/5, sev3-ui pass. Live invite/credit/pack proof owed.
- **#127 indigo vs green (sev2, John call):** apex accent still indigo
  `#454cd0` (brands.json/site.css/auth fallback); v5.css states green is
  mockup accent, not a token change. No change made — brand decision.
- **#128 hiring/FCRA (sev2, partial local fix):** pricing blurb clean,
  trust/terms prohibit employment use; no preset buttons in current
  index/research HTML, but `?preset=hiring` still arms broad search and
  the web preset's `fcra` field is rendered nowhere. Fixed local: CLI
  hiring preset now carries FCRA ethics line (+test). Rename/remove vs
  accept-with-warning remains John's call; sev2 stands.
- **#130 broad benchmark (sev2, partial local/API):** 2026-12-16T03:52Z
  source probe 10/12 answered (Arquivo 1.0s, Ghostarchive 1.9s, CC index
  0.6s, Bluesky/Mastodon/oEmbeds ≤1.5s); Wayback CDX probe timed out
  25.5s and MemGator 530 — didn't-answer, not zero. Per-network CDX
  first-pattern @jack (limit 5, parallel): 10/14 answered, 4
  pattern-empty (instagram/facebook/threads/bluesky — other patterns/
  sources may answer), wall 5.7s. This is NOT the prod all-sources
  benchmark; real-browser re-run + Worker cost still owed before claims.

## Tests this pass
pytest non-e2e 299 passed; targeted node suites above all pass.
Open: sev3=4 gates (#109 live, #110, #111, #112 live), sev2=3
(#127, #128, #130), sev1=0 new. Nothing closed.
VERDICT: DO NOT SIGN sev4=0 sev3=4 STATE: local
