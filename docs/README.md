# ArchiveCheck docs index (2026-12-15)

Docs hygiene: one canonical home per fact; gaps → GitHub issues; superseded archived with manifest. Before: 503 files / 62.17 MiB. After cleanup: 276 files / 36.7 MiB in-tree; 229 files preserved in `~/workspace/archive/docs-cleanup-2026-12-15/` (3 tarballs + MANIFEST.json SHA256).

## Canon
- `design-development-workflow.md` — SDLC/UI gates
- `all-networks-sources-2026-12-14.md` — search aggregator model
- `brand-registry.md`, `adr/` (0001–0006)

## Current / left-off
- `prod-gates-marketing-readiness-2026-12-15.md` — left-off/gates (status header)
- `issues-ready-2026-12-15.md` — 22 gap payloads; filed #108, 21 ready not filed
- `feature-gap-audit-2026-12-15.md`, `e2e-gap-2026-12-15b.md` — evidence/status only
- `alias-brand-signin-2026-12-15.md`, `track-c-verify-2026-12-15.md` — #109/#110 local fix + Track C status (#109–#112/#127/#128/#130); live proof owed, issues are the backlog
- `track-a-search-fixes-2026-12-15.md` (#113–#117), `track-b-billing-2026-12-15.md` (#118–#126/#129) — local batch status; `verify-issues-109-130-2026-12-15.md` — independent verification of #109–#130, asset 20261215j, local only
- `ui-mockups-20261215-v5/` — current mockups; UI acceptance John's
- `connections-audit.md`, `clerk-webhook.md`, `credits-ledger.md`, `launch-marketing.md`, `marketing-drafts-ready.md`, `marketing-gates-2026-12-14.md`, `seo-john-steps.md`, `seo-monitor.md`

## Evidence (dated, preserve)
2026-12-14 audits/research, 2026-12-15 verifies/fixes, `ui-screenshots-v5-local/`, `ui-screenshots-v5-fix-20261215/`, first+last 20261214 screenshot rounds, `ui-screenshots-auth-states/`, `shots-sev3-20261215/`. Duplicate home=dashboard=research shots are evidence of signed-out rendering, kept deliberately.

## Re-verify (Nov, referenced by code)
`clerk-auth.md`, `stripe-webhook.md`, `data-sources.md`, `pricing-features.md`, `analytics.md`, `memgator-deploy.md`, `cloudflare-deploy.md`, `email-setup.md`, `subdomain-branding.md`, `ssr-branding.md`

## Superseded? (marked in-file, verify before use)
paddle/stripe-vs-clerk/auth-options, naming/branding-seo, rename/track/push/clerk-env-swap, canonical/storage/cloudflare-hosting/data-sources-cloudflare, seo-plan, web-search-ux/layout-v2/task-list/ui-migration, osint-tools, issue-audit-evening.

## Archived 2026-12-15 (tarball+manifest, not deleted)
Mockups v1–v4, middle 20261214 screenshot rounds + shell, marked-superseded MDs, stale `issues.md`/`issue-tracker.md`/drafts, prod-gap/readiness. Restore from archive dir above.
