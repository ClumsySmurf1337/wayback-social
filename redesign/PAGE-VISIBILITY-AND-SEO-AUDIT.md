# Page visibility, conversion and SEO audit

This records the intended public/app boundary and current issues to verify. It is a design audit, not a claim that every service state has been tested. Source code, plan configuration, the live product and the user's latest flow decisions govern the mockup.

## Intended visibility

| Ordered surface | Signed out | Signed in | Primary next action | Search/data boundary |
|---|---|---|---|---|
| `/` homepage | Visible; one simple real Free handle/network search and the public navigation | Bare homepage routes to the Dashboard; explicit search route can remain available | Run the limited search or sign in | Apply configured Free result/date limits. No full mode tabs, advanced filters, sample-result panel or pretend success. |
| Search response | Show that user's real loading, empty, partial, result or failure state | Full search behavior belongs to Dashboard | Retry, inspect real results, or continue in Dashboard | Never turn failed/partial archive requests into “no results”; don't fabricate URLs or status labels. |
| Sign-in | Real Clerk entry and public sign-up action | Account menu / sign out | Return to the originating user intent after auth | No hand-built credential collection; preserve provider state and not leak search parameters into public URLs/logs. |
| Dashboard | No guest dashboard. Redirect/return to homepage sign-in path | Default authenticated application view; full search and account workflows | Run search or continue a real workflow | Actual tier gates, usage and service states only. Account, billing, usage, packs and history remain available. |
| Research Tools | Public overview and sign-in gate | Actual Batch, Deleted diff and Citations tools, if configured | Sign in / run an available workflow | Do not expose live functionality to guests or claim tools that source does not provide. |
| Pricing | Public | Public | Select a configured plan/action | Prices, periods, benefits, limits and checkout availability from repository configuration. |
| Sample Report | Public, clearly marked illustrative | Same | Return to search | Existing sample only; labels distinguish it from live search. |
| Guides and article pages | Public, source content | Public, source content | Read relevant guide or search | Preserve existing 10 articles/links. Avoid speculative data and stale claims. |
| Trust & Safety | Public | Public | Understand limits and contact path that already exists | Don't imply truth, intent, complete archive coverage, private access or content removal. |
| Terms / Privacy | Public full text | Public full text | Follow source links / contents | Keep all repository text and destinations; no generated clauses. |
| 404 | Public | Public | One primary Search recovery path | No fake routes or duplicate recovery CTAs. |

## Conversion and hierarchy checks

- The homepage's primary task is obvious in one glance: enter a public handle, choose a network, run the Free search. Keep only the configured limit explanation and necessary public navigation there.
- Pricing, Guides, Trust & Safety and legal pages stay public because they support informed signup, discoverability and trust. Research Tools may explain access publicly; its workflows remain gated.
- Every page should have one primary action and clear next steps. Account, billing and sign-out live in the authenticated top-right account control; no bottom toolbar or staging selector.
- Loading, empty, partial and error states must preserve the user's input and explain the next action. A failed archive source must not look like a valid empty result.
- The shared brand configuration needs to determine visible identity, theme and relevant copy for the active host. Brand QA is later than the ArchiveCheck design pass.

## SEO and factual-content findings to resolve after UI polish

- The homepage metadata now describes the limited Free search and signed-in workspace without hardcoding network counts or paid prices. Its JSON-LD includes only the configured Free offer; limited-time paid launch prices are intentionally omitted from structured data. The pricing page metadata describes plans/limits, with prices rendered from repository configuration in the page.
- Public page titles and descriptions should describe actual page intent. Auth-only Dashboard is already `noindex, nofollow`; confirm canonical and host-derived title/description behavior for each configured brand.
- Some guide descriptions mention competitor prices or feature details that can change. Confirm dates and source claims before publishing updates; editorial rewrite remains in `COPY-AUDIT-BACKLOG.md`.
- Avoid revealing account/search data through titles, query strings, canonical links, previews or logs. Confirm URL semantics for the limited homepage route, login return and Dashboard.

## Open validation

Current captures establish only selected viewport/state combinations. Still verify auth return and sign-in errors, real service result states, each billing mode, keyboard and screen-reader interaction, 200% zoom, full navigation on mobile, and metadata/theme across configured hosts. See `source-to-page-checklist.csv` and `proposed-redesign/DESIGN-AUDIT.md`.

## Mobile shell follow-up

At 390px, the signed-in app nav toggle exposes Search, Dashboard and Research tools, while the Account disclosure remains in the header. The duplicate signed-in footer app links are hidden; Terms, Privacy and the product-limit statement stay in the footer. Guest nav/footer rules continue to preserve public discovery links while hiding Dashboard/Research. The homepage full-workspace link remains the explicit sign-in/return bridge for a user who needs more than the limited Free search; it carries the query through the existing session handoff and does not run another search. This behavior passed the existing simulated auth return test, but real Clerk return is still outstanding.

The 390px local browser pass found no horizontal overflow on Homepage, Pricing, Sample, Research, Guides, Trust, Terms, Privacy or the explicit branded 404 page. The Dashboard footer and hamburger states were also inspected. This is selected mobile evidence, not proof for all devices, breakpoints, assistive tech or signed-out provider states. Static metadata tests passed and the served homepage plus pricing SEO check passed 23/23 against the current worktree.


E2E evidence: the project runner passed 54 selected page reflow/homepage/footer/Account cases and 11 signed-in Dashboard/mobile workflow cases using local simulated authentication. Those tests generated fresh 390px and 1280px screenshots. Static metadata tests passed 12/12 and the served local homepage/pricing SEO checks passed 23/23. They do not validate real Clerk, production providers, real billing, assistive technology or every configured host.
