# ArchiveCheck redesign inventory (in progress)

Source: GitHub issue #138 and `docs/old-layout-2026-12-16`; implementation source: `web/`. Worktree based on `origin/develop` at 2cd1cac. Screenshot counts below include six host variants and desktop/mobile where noted. The user subsequently identified the earlier ChatGPT conversation; the attached earlier pack and approved homepage reference are copied under `redesign/source/`. Its pricing notes may be stale; the checked-out repository is authoritative.

| Surface | Existing source | Screenshot coverage | Status |
| --- | --- | --- | --- |
| Search / home | `web/index.html` and associated search scripts | Six hosts, signed out and signed in, desktop and mobile | To design and verify |
| Search results, loading, empty, error | `web/index.html` and search scripts | ArchiveCheck desktop only, one capture per state | Mobile and other host variants uncaptured; proposed designs needed |
| Sign-in | `web/auth-ui.js`, shared navigation | ArchiveCheck desktop modal only | Mobile and other host variants uncaptured; proposed designs needed |
| Pricing | `web/pricing.html`, `web/pricing-ui.js`, `pricing.yaml` | Six hosts, signed in/out, desktop/mobile | Use configuration; verify checkout states |
| Dashboard | `web/dashboard.html`, `web/dashboard-ui.js` | Six hosts, signed in/out, desktop/mobile | Signed-in Dashboard is the default app view. Signed-out route redirects to homepage/sign-in; no guest Dashboard page. |
| Sample report | `web/sample.html` | Six hosts, desktop/mobile | Label sample data |
| Research tools | `web/research.html` | Six hosts, desktop/mobile | Signed-in tabs, progress, exports and errors require further state inventory |
| Guides | `web/guides/index.html` and ten article directories | Six hosts, desktop/mobile index | Article views not captured; proposed designs needed |
| Trust & safety | `web/trust.html` | Six hosts, desktop/mobile | To design and verify |
| Terms | `web/terms.html` | Six hosts, desktop/mobile | Preserve full source content |
| Privacy | `web/privacy.html` | Six hosts, desktop/mobile | Preserve full source content |
| 404 | `web/404.html` | Six hosts, desktop/mobile | To design and verify |

Shared components to audit: host-dependent branding and metadata, navigation and mobile menu, authentication modal, footer, dialogs, forms, buttons, cards, tables, alerts, accessibility focus and status feedback. This inventory is paired with `redesign/source-to-page-checklist.csv`, the 161-capture source index, the ordered page review and the proposed page/state previews. Remaining uncaptured or live-service-dependent states are listed in the audit docs; simulated captures are labeled.

After a fresh fetch, `origin/main` has 51 additional history commits and zero unique commits on `origin/develop`, but `git diff origin/main origin/develop` is empty: their current trees are identical. Terms, privacy and pricing files have matching SHA-256 hashes. The worktree is correctly based on develop; recheck before a PR.

## Component and state inventory

- **Shared shell:** wordmark and host-specific theme/copy; navigation, responsive menu, sign-in/account controls, footer and legal links; skip link, page titles and landmarks. `web/brands.json` is the brand source; `scripts/sync_brands.py` generates client and middleware copies. Host resolution and preview behavior must be verified using the existing code rather than a separate brand registry.
- **Home/search:** hero and plan summary; Handle, Post URL and Pro Keyword tabs; network picker; all-networks option; dates and clear controls; advanced limit; submit; status, progress and pause/stop/resume; loading skeleton; result tabs, filters, locked networks, results table and export actions; retry and sample fallback; sample result, explanatory steps and accordions. Required states include default, validation, loading, paused, stopped, success, empty, upstream error, bot-check failure, gated/locked results and sample.
- **Sign-in/account:** checking, signed out, modal, signed in, load failure, close and sign-out; authentication provider interaction cannot be inferred from a static screenshot.
- **Pricing:** one-time/subscription options, five tiers, feature comparison, trial/passes, top-up, checkout and feedback dialog. Read prices, feature flags and caps from generated configuration backed by `pricing.yaml`; never imply unlimited paid caps.
- **Dashboard:** no guest Dashboard shell. Signed-out route returns to homepage/sign-in; authenticated default view includes full search, usage, evidence, billing, linked plan, seats, packs, recent history and empty history.
- **Research:** guest sign-in prompt; authenticated last-search context and source filter; Batch, Deleted diff and Citations tabs; inputs, running/paused/stopped status, results, export and tier restrictions.
- **Sample:** summary, timeline, networks, status meanings, evidence-pack explanation, CTA and limits.
- **Guides:** index plus ten articles: ArchiveCheck vs Social Catfish; vs waybacktweets; brand monitoring; catfish check; changelog; evidence pack for lawyers; Instagram; tweets; journalist deleted claim; archive limits.
- **Trust:** honest limits, permitted and prohibited uses, FCRA and legal-use disclaimers, privacy and abuse/takedown information. **Legal:** retain all Terms and Privacy text, headings and links. **404:** recovery navigation.

## Capture limitations requiring proposed designs

The file named `apex-search-results-desktop.svg` displays a bot-check failure rather than actual results, and `apex-signin-modal-desktop.svg` displays a sign-in load failure rather than an open modal. These filenames therefore do not establish a captured successful results view or sign-in modal. The signed-in captures use mocked APIs and a stubbed account; the accompanying evidence reports empty and upstream-error paths share the same timeout text. Their manifest also records DeletedProof titles on apex captures, so do not treat them as proof of correct host branding. Mobile search and sign-in states, guide articles, authentication provider states, and interactive research/checkout outcomes need clearly labeled proposed designs and/or independent verification.

Live observation (2026-12-18): on `archivecheck.northforgelabs.dev`, the home page Sign in button opened a dialog headed “Sign in to ArchiveCheck” with an email address field, Continue, Sign up and Close. No credentials were entered. This establishes the visible initial desktop dialog only; provider validation, verification and mobile states remain uncaptured.

Live authenticated observation (2026-12-18): dashboard shows usage, search activity, evidence reports, billing, account, cloud packs and recent history; the observed account was an administrator, so its unlimited access is not a paid-plan claim. Research tools expanded to Batch, Deleted diff and Citations. No live searches or account modifications were performed. The browser session was left signed in.

Capture review: reviewed the earlier pack's desktop/mobile contact sheets across apex, app, verify, osint, legal and preview, plus the signed-in search loading/empty/error and dashboard captures. The mocked mobile dashboard wraps long KPI values mid-word and its floating navigation overlays content; the redesigned layout must address both. Live signed-in views of dashboard, research, pricing, sample, guides, trust, legal and 404 were checked; all ten guide article routes were read by heading. The live account remains signed in.
