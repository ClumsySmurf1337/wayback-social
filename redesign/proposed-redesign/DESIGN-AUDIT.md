# Proposed design audit — in progress

Audit scope: the image references, issue #138 capture inventory, actual `web/` source and a read-only live-site review. An image cannot establish accessibility or functional behavior. Findings below are design requirements and risks, not a certification. Source wording and behavior supersede text drawn by the image generator.

| Priority | Surface / finding | Action before acceptance | Evidence |
| --- | --- | --- | --- |
| Critical | Pricing mobile image claims the product can delete or remove posts. | Remove the fabricated row; build comparison from `web/config.js`, generated from `pricing.yaml`. | `images/pricing-mobile-proposed.png`; `web/trust.html` says the service cannot delete posts from archives. |
| Critical | Legal image contains fictional headings, update date and PDF action. | Use complete source Terms/Privacy text and links; no generated clauses or invented PDF action. | `images/legal-layout-proposed.png`, `web/terms.html`, `web/privacy.html`. |
| Critical | Sample reference uses generic invented status categories. | Preserve actual verified sample and status meanings, mark illustrative and not live. | `images/sample-report-proposed.png`, `web/sample.html`. |
| Critical | Trust reference omits substantive limitations and introduces an unsupported request workflow. | Preserve all actual disclosures and email contact; do not claim archive content can be deleted by this service. | `images/trust-proposed.png`, `web/trust.html`. |
| High | Captured successful results are missing; empty and error mocked evidence share timeout wording. | Design and test distinct states only where actual behavior supports them; show partial results honestly and avoid fake counts. | Issue #138 search-state captures and signed-in evidence README. |
| High | Error concept repeats error, guesses cause and removes primary search control. | Preserve inputs and search action, show actual status once, provide retry/sample, preserve partial results. | `images/search-error-proposed.png`. |
| High | Sign-in image is static while the live flow is provider-controlled. | Use real Clerk modal, verify labels, focus, Escape, return and error states; do not accept credentials in a fake control. | `images/signin-proposed.png`; live initial modal observed. |
| High | Mobile signed-in dashboard capture breaks long KPI text and overlays content with bottom navigation. | Reflow values without breaking words; ensure nav does not obscure content and remains usable at zoom. | Issue #138 signed-in mobile capture. |
| High | The mobile pricing reference has 1024 image pixels and is not proof of a 320–390 CSS-pixel layout. | Test actual responsive widths and keyboard-accessible comparison scrolling. | `images/pricing-mobile-proposed.png`. |
| High | Guides image omits and repeats links. | Keep all ten repository articles and source descriptions; validate each link. | `images/guides-proposed.png`, `web/guides/`. |
| Medium | 404 concept repeats the Search recovery path. | Use one primary Search path and source-backed secondary routes. | `images/404-proposed.png`. |
| Medium | Signed-in and signed-out navigation differ in actual behavior. | Preserve account/research access and all relevant routes in the shared responsive shell; test both states and actual host configurations. | `web/branding.js`, live signed-in site. |

## Validation approach

Use the installed Build Web Apps frontend testing/debugging skill for browser interaction and desktop/mobile screenshots; design-audit for hierarchy, alignment, spacing and state coverage; web-design-guidelines for current interface rules; design-system and ui-ux-pro-max for tokens, contrast, focus and touch; and Superpowers verification before handoff. The W3C WCAG 2.2 principles cover keyboard operation, labels, adaptable text and status feedback. Verify actual rendered content at 320, 390, 768 and 1280 CSS pixels, 200% zoom, keyboard and reduced-motion settings; test all configured themes. Automated checks supplement, not replace, manual assistive-technology testing.

## Tool selection

`find-skills` review found that the installed Build Web Apps frontend testing/debugging, design-audit, web-design-guidelines and ui-ux-pro-max already cover screenshot comparison, responsive UI and accessibility review. Additional public visual-testing candidates had low adoption and overlapped the installed workflows, so no extra skill was installed. See https://skills.sh/ for the directory. The local `ui-ux-pro-max` SKILL.md is readable but its `scripts` entry is a plain broken path rather than an installed executable; apply its documented guidance directly and record the missing helper as a tooling gap.

## New product-flow direction (user confirmed)

The user confirmed the homepage must run a **real free-tier search**, with a limited, approachable control set; the signed-in Dashboard must provide the full real search engine subject to the account's actual plan. The prior concepts that place the full search form on the homepage and the dashboard concepts that omit or invent controls are superseded for flow. The handoff, query persistence, tier enforcement and login return path need new designs and implementation tests. Do not silently change prices or limits, simulate real results, or remove existing search functionality.

The actual auth gate currently redirects signed-out Dashboard visitors home. The existing signed-in search form lives on the homepage, not the Dashboard. Both behaviors conflict with the newly requested flow and require an explicit controller/navigation refactor and regression tests; a visual-only overlay does not satisfy it. Query transfer needs a privacy-preserving design and must not trigger unrequested duplicate searches.

The revised homepage image conflates the Free broad-search display limit with an "up to 2 networks" input limit; the repository's broad search can check all networks and show Free results from two. The revised Dashboard image marks the advanced limit control Pro-only, which is not supported by the source. Both require correction in any HTML implementation. The mobile homepage image is a composite rather than a precise 390 CSS-pixel implementation, so actual responsive layout must be tested.


## Dashboard comparison and rejected direction

The user rejected `images/dashboard-search-mobile-proposed.png`: its large stacked form consumes the dashboard, pushes account and work context below the fold, and an image alone does not demonstrate responsive behavior. The rejected draft was removed from the gallery at the user’s request; it was not a tested responsive design. The new design must accommodate real existing account, usage and search functions without invented metrics, controls, notifications or results.

Visual comparisons: [Dribbble dashboard-search gallery](https://dribbble.com/search/dashboard%20search) shows distinct app navigation, a content workspace and compact contextual controls; [Rasmio research SaaS case study](https://www.behance.net/gallery/200695685/Rasmio-UXUi-Design-SaaS) illustrates a research interface and a separate narrow-screen presentation; [Dribbble filter collection](https://dribbble.com/nick-ks/collections/1608361-Filters-web) provides examples of filters associated with results. These are visual inspiration, not evidence that their features or data exist in ArchiveCheck. Some galleries contain illustrations rather than tested products.

Design implications: on desktop provide consistent app navigation, an overview of real account/usage information, and a focused full-search workspace with results and filters in context. On mobile reflow navigation and essential actions first, collapse secondary options without hiding their availability, keep account context reachable, and prevent navigation from covering content. Show distinct initial, loading, result, empty, partial and error states with accurate source data; do not create a permanent oversized placeholder. Validate real HTML at 320, 390, tablet and desktop widths, keyboard operation, zoom and touch targets.

The first desktop exploration (`dashboard-overview-exploration.png`) improves navigation hierarchy but fails the source audit: it invents projects, collections, saved-work search, account identity, a global search shortcut, and non-existent archive categories. Its empty-state panel is also oversized. It was removed from the gallery at the user’s request and is not an implementation specification.


`dashboard-wireframe.html` is an unconnected responsive layout draft using existing dashboard section names. Search mode selection changes the visible draft fields; network options and the search action remain unconnected. It has not passed browser, accessibility, or functional validation and is not the integrated dashboard. The real implementation must retain every source control and state, and use actual brand configuration.

### Browser inspection of dashboard wireframe

At 320 CSS pixels the draft reflows into one column, but repeats navigation above the search form and leaves account context below it. The disabled search button visually resembles an enabled button. At 1440 pixels the layout presents search beside account context, but the draft omits the live usage overview, search activity, billing action, account actions, evidence logging, and history controls. The live site exposes those functions, so this draft is not ready to replace it. No claim of functional, keyboard, zoom or full responsive coverage follows from these screenshots. The real signed-in dashboard was restored after inspection.

The next wireframe iteration adds unconnected placeholders for usage, search activity, evidence logging, history clearing, billing and sign-out. They are disabled and must be replaced by the existing real controls during integration. This revision has not yet been visually retested.

### Workflow and navigation correction

The user rejected treating Dashboard primarily as account cards. The dashboard must make real search and research workflows the main task, with account, plan, billing and sign-out reached from a top-right account control. Remove the bottom toolbar; keep all destinations reachable in a responsive top navigation or accessible menu. Do not silently remove billing, evidence packs, usage or history. Existing research functions and plan limitations are the source of truth; do not invent workflow types or claim unimplemented capabilities.

The UI/UX Pro Max skill prioritizes visible focus, labels, keyboard operation, adequate touch targets, progressive disclosure and responsive layouts. [Carbon profile-menu guidance](https://www.carbondesignsystem.com/building-blocks/core/patterns/disclosures) supports grouping account and session actions in the header; [Material app-bar guidance](https://m3.material.io/components/app-bars/guidelines) supports a small set of contextual top actions. These patterns inform the design; the actual implementation still requires keyboard and screen-reader testing.

The previous `dashboard-wireframe.html` is superseded as a navigation and workflow design: it presents account content as dashboard cards and does not yet offer working workflows. Do not integrate it as-is.

Local browser inspection: an authenticated local Dashboard showed the new Account disclosure and no generated bottom toolbar; opening the disclosure exposed the account and billing destinations. The older My account link was duplicated, so the signed-in redesign now hides that duplicate. The local browser shared an authenticated session, so the guest state was not verified by this check. Keyboard behavior, the duplicate-link fix and narrow-screen interaction still require verification.

Mobile local inspection at 390px showed the Account control and no bottom toolbar after authentication resolved. The page remains dominated by old usage cards and duplicate dashboard actions; the intended workflow-first redesign is not yet achieved. The added workflow section was not visible in this inspection despite being present in the locally served HTML, so its rendered visibility needs investigation before treating it as complete. Guest state and keyboard operation remain unverified.

Follow-up: the earlier local inspection used a stale cached document. A fresh URL loaded the current local HTML and confirmed the workflow section was visible after sign-in. The mobile view still duplicates the New search / Research tools actions and places account chrome before the workflow; it remains a transitional layout, not the requested full search workspace.

The PastProof local branding screenshot showed a purple primary search button and a low-contrast outline control against the dark theme. Shared button styles were updated to use the active brand accent and ink directly. This visual change requires rechecking on all brands, including disabled and focus states; the screenshot is not evidence of the corrected appearance.

### Integrated dashboard review (local, simulated account)

The live-code dashboard now puts the existing workflow shortcuts beside the full search form at desktop widths and stacks them at 390px. Account and billing remain reachable from the top-right account disclosure; no bottom toolbar is injected. Usage, evidence packs, history, billing and account sections are retained. Empty history no longer displays an inert pagination control or empty table. The simulated signed-in desktop and mobile captures are in the gallery; the captures use a test account and local API failures, not a real user's data. The earlier visibility concern above is superseded by these local captures. Reflow, search using simulated archive responses, and history recall/clear were tested; real signed-in service behavior, complete keyboard review, and the dense mobile search flow still need further audit.

### Preview search observation

On the deployed branch preview, a real signed-out single-network Free search completed with 19 indexed captures, showed the newest 10, and disclosed that two archive checks had not answered. The search included an indexed URL whose final path component did not look like a post identifier. An archive index entry does not establish that the captured page is a post, nor its contents. The shared results heading and count now describe original URLs rather than asserting verified posts; incomplete-search wording no longer asserts that shown captures are verified. Whether the upstream query should filter or classify malformed and non-post URLs remains an open data-quality question and must be evaluated per network without silently discarding legitimate captures. This observation does not verify signed-in search or every archive source.
