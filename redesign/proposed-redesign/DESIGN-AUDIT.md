# Proposed design audit

Status: local proposal build, pending product review and develop-preview verification. The audit compares issue #138 captures, the approved user references, the current repository, responsive browser renders and current interface/accessibility guidance. Screenshots are evidence of layout only; simulated states are labeled and do not stand in for live account or search data.

## Approved information architecture

- **Public homepage:** one real Free-limited search with network and handle controls, configured limit explanation, and public navigation. Full search modes, extra filters and example results are excluded.
- **Sign-in:** provider-controlled sign-in/sign-up. Preserve the user's intended destination/search through the supported auth return path.
- **Signed-in Dashboard:** default app view after authentication. Full search, workflow entry points, usage, recent activity/history, evidence packs, plan/billing and account actions remain reachable. Account and billing open from the top-right Account control; no fixed bottom app toolbar.
- **Public supporting pages:** Pricing, Sample Report, Research Tools overview, Guides and all guide articles, Trust & Safety, Terms, Privacy and 404. Research tools remain gated for signed-out users. The Sample Report is clearly illustrative.
- **Branding:** one shared layout and style system. Existing hostname configuration selects brand name, copy, logo and theme tokens. Complete host-by-host verification after ArchiveCheck UI acceptance.

## Current review findings

| Priority | Finding | Current evidence / remaining work |
| --- | --- | --- |
| High | Real auth return/cancel/error and account states are not fully exercised in the local static runner. | Verify Clerk and return paths in the develop preview. Simulated signed-in captures are labeled as simulated. |
| High | Brand variants have not had a full visual, metadata and contrast sweep. | Verify each configured hostname and logo/theme variant after the shared design is accepted. |
| High | Search service results may include archive index URLs that are not obviously post URLs; partial service responses must remain distinct from empty results. | Preview observation is recorded in `PAGE-VISIBILITY-AND-SEO-AUDIT.md`. Investigate classification with source-backed rules per network; do not fabricate or silently discard captures. |
| Medium | Current selected screenshots cover 390px and 1280px, plus a pricing tablet capture. | Capture/review 320px and 768px, and verify actual 200% browser zoom. Selected reflow tests do not imply every state was visually audited at each width. |
| Medium | Billing, usage/history, pack, Batch, Deleted diff and Citations service states need real configured bindings. | Verify populated/empty/error states and plan gates in develop preview. |
| Medium | The local static server does not map arbitrary unknown paths to the branded 404. | Verify Cloudflare 404 routing in the develop preview. `/404.html` itself is branded and responsive. |
| Medium | Accessibility review is partial. | Complete keyboard/focus, labels, announcements, reduced motion and screen-reader checks on primary public and authenticated flows. |

## Responsive regression result — 21 December 2026

The all-page browser sweep exercised 560 route, state, navigation, contrast, legal-anchor, pricing-control and viewport cases across the five configured brand themes. All 560 passed after changing the test harness to observe the final auth redirect without waiting on a transient load event. A targeted 320px regression initially found Dashboard overflow caused by its plan-limit badge and the full-width dashboard section link row. Both were constrained/reflowed without hiding controls; all 20 signed-in Dashboard brand/viewport cases then passed at 320, 390, 768 and 1280px. This is local browser evidence and does not replace live Clerk or deployed preview verification.

The 559-case sweep confirms reflow and no horizontal document overflow; it does not visually compare all 559 combinations or certify WCAG conformance. The visual review captures remain 390px mobile and 1280px desktop for every public route/article, with selected additional Dashboard and pricing tablet previews.

## Visual and interaction audit

The approved direction uses a white app shell, pale neutral page background, indigo accent, restrained borders, compact cards and readable dark text. Keep a consistent spacing/type scale and page header/footer treatment. Pricing uses compact responsive plan rows/cards with feature comparison; preserve repository values and avoid oversized promotional card layouts. Terms and Privacy remain readable, full-length text with usable contents navigation and no placeholder bars.

Navigation uses a responsive top shell. Mobile menu and Account disclosure remain distinct, labeled controls with visible focus; no sticky bottom toolbar or staging selector. Existing 160ms disclosure transitions respect `prefers-reduced-motion`. Forms use persistent labels and native controls. Search states preserve entered values and report actual loading, empty, partial, result and failure states without collapsing service errors into “no results”.

The previous review ZIP was checked against this source tree and current previews. Keep the approved homepage reference as the public design anchor, but apply the later flow correction: one small Free search on Home, with account/sign-in navigation to the authenticated workspace. The approved compact pricing, sample-report and research references remain the page-level visual targets; unsupported copy inside those images is ignored. For Dashboard, use the live page for existing workflows and actual account structure, and use external dashboard pattern research only for hierarchy and responsive interaction. The current mockup captures use one consistent shell and component style rather than turning the public homepage into a dashboard.

Production comparison: the live signed-in Dashboard and product pages still show the older fixed bottom app bar and more card-heavy/duplicated page structure. The local proposal removes that toolbar, moves account actions to the top-right Account control, keeps Terms and Privacy as full readable text, and keeps the full search/workflow surface in Dashboard. The production page remains the behavior/content source for real capabilities; its older layout is not the visual target.

The current signed-in production Dashboard was rechecked in the existing authenticated browser tab. Its actual capability inventory is: new search, Research Tools, plan/usage, search activity, evidence reports, billing portal, account/sign-out, cloud evidence packs and recent search history. Preserve these paths and their plan gates in the proposal. The layout comparison records a legacy bottom app navigation and account links; the proposed shared shell makes account actions available in the top-right control and uses page-level navigation without a fixed bottom toolbar. Production account-specific values are intentionally not copied to proposal captures.

Public product and SEO text should answer what ArchiveCheck does, what Free allows, and where full workflows live. Public content can support discovery and signup, but do not expose account data, full authenticated tools or fabricated evidence. Existing Terms and Privacy copy, source links, prices and plan limits remain authoritative.

## Validation completed

### Shared header and homepage cleanup — 21 December 2026

- The top navigation now uses the same text-first link styling and active-page treatment on every route. The active item is recalculated from the URL, including nested guide pages and browser back/forward navigation, rather than relying on copied template classes.
- Removed the sidebar-only icon and section-label injection from the top navigation. On mobile, the public CTAs stay in the header row while the link list opens from the menu control; the opened links keep 44px minimum targets and a short reduced-motion-aware transition.
- Updated the signed-out CTA to match the approved “Upgrade” label and send visitors to the repository-backed Pricing page. Home remains one real Free-limited search; staging selector and duplicate homepage teaser sections remain absent.
- Browser checks: 11/11 header-route/mobile-keyboard cases passed; 36/36 public page reflow captures passed for 390px and 1280px except the Research route, whose pre-existing test waits for a local auth state the static runner does not provide. The previously run combined selection passed 42 and failed only that Research auth wait. No production account or search data was used.
- The 320/768 viewport, live auth and per-host verification remain in the open review list below.

- `tests/e2e/test_redesign_page_coverage.py` plus `tests/e2e/test_ssr_branding.py`: 575 passed (560 page/flow and 15 server-rendered brand checks). The redirect assertion now waits for the resulting route and the full run passed.
- The browser suite covered all public routes and ten guide articles, signed-in Dashboard/research flows, signed-out routing, pricing controls, legal anchors and keyboard menu behavior. Layout dimensions were checked at 320/390/768/1280px; brand values were checked for all five configured themes. It found and resolved a 320px Dashboard overflow.
- `tests/e2e/test_ssr_branding.py`: 15 passed. `tests/test_ui_tokens.py tests/test_brands_sync.py`: 17 passed. `web/branding.test.js` plus tier/search-session/CDX Node suites: 27 passed.
- Earlier focused checks remain valid: `web/pricing-ui.test.js` passed 59 assertions; the compact mobile pricing rows passed at three widths; Free mode passed a simulated archive-search flow. Served homepage/pricing SEO assertions passed 23/23.
- Visual captures cover each public page/article at 390px and 1280px, plus selected Dashboard states and a 640px pricing view. The latest broad responsive test checks geometry, not pixel-level visual equivalence at every brand/viewport combination. Gallery images include alt text.
- The full feature matrix and text-fetch top-up remain below the compact mobile pricing rows. The page is long on mobile, but comparison information stays available in a scrollable responsive layout; review this density decision.

These checks are not WCAG certification or production service verification. Free-mode enforcement is checked by server resolver/search-session/proxy tests and a simulated search flow. No push or deployment was made. Remaining checks are listed above and in `MOBILE-REFERENCE-AUDIT.md`, `USER-FLOWS.md`, `REFERENCE-IMAGE-AUDIT.md`, and `redesign/PAGE-REVIEW-ORDER.md`.

## Design references

The approved reference images and route previews are in `approved-references/` and `images/`; `index.html` presents them. Dashboard visual research included [Figma dashboard templates](https://www.figma.com/templates/dashboard-designs/), [responsive SaaS dashboard examples](https://www.untitledui.com/components/dashboards), [Dribbble dashboard search examples](https://dribbble.com/search/dashboard%20search), a [Dribbble responsive dashboard case study](https://dribbble.com/shots/27386648-SaaS-Analytics-Dashboard-UI-UX-Design), and [Material 3 desktop adaptive layout](https://m3.material.io/foundations/desktop/components) and [app bar guidance](https://m3.material.io/components/app-bars/guidelines). Interaction guidance also reviewed [Carbon disclosure patterns](https://www.carbondesignsystem.com/building-blocks/core/patterns/disclosures). These inform hierarchy, density and responsive navigation only; they do not imply ArchiveCheck features. Figma and Dribbble work is visual inspiration, not product evidence.
