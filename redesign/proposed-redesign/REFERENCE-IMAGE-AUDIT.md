# Reference image audit

## Visual direction retained

These user-approved images are kept as inspiration for color, spacing, hierarchy and component treatment. Their copy, prices, limits, result labels, data, controls and legal text are not a source of truth.

- `approved-references/homepage-inspiration.png` — approved ArchiveCheck homepage direction. Apply the later requirement that the homepage stays focused on one limited, real Free search and essential navigation.
- `approved-references/pricing-visual-direction.png` — approved compact pricing layout direction. All plan details and features must come from repository configuration.
- `approved-references/sample-report-visual-direction.png` — approved sample report composition. The report must remain visibly illustrative and use existing sample/status content.
- `approved-references/research-tools-visual-direction.png` — approved Research Tools layout direction. Access gates and available tools must match source code.

## Page reference selection

| Page | Chosen ZIP reference | Why this is the visual anchor | What repository/prod evidence overrides |
| --- | --- | --- | --- |
| Homepage | `homepage-inspiration.png` | Clear headline, single primary search area and calm two-column desktop composition. | Later direction narrows it to one Free-limited search; no fake result or extra dashboard widgets. |
| Pricing | `pricing-visual-direction.png` | Compact plan rows and a readable comparison structure, rather than oversized promotional blocks. | `pricing.yaml` supplies every amount, period and limit; actual pass/top-up behavior remains source-backed. |
| Sample Report | `sample-report-visual-direction.png` | Clear report summary/timeline and side context. | Repository sample content/status, not placeholders or invented claims, supplies report text. |
| Research Tools | `research-tools-visual-direction.png` | Separates the guest access gate from the tool overview and gives tools distinct panels. | Existing Research code determines available tools, limits and signed-in states. |
| Dashboard | No approved image reference in the ZIP | Use the signed-in production capture to preserve real workflows, then apply the shared visual system and current dashboard interaction patterns. | Production's existing bottom app bar and legacy card layout are deliberately not copied; current account, billing, search, evidence and history functionality is retained. |
| Terms and Privacy | No approved screenshot as a content reference | Use the shared reading layout with a stable contents list and text measure. | Full repository legal text and links override all generated images. |

## Removed from active references

Reviewed all 25 PNGs in the task's generated-image folder. Four duplicate or near-duplicate concepts correspond to the approved Research Tools, Sample Report, Pricing and homepage references already copied into `approved-references/`. The remaining 21 drafts are excluded from the active pack because they conflict with the approved direction, current flow, source-backed content or readable-text requirement. Their dispositions are recorded by concept below; none is treated as a product, legal, pricing or results source:

- `404-proposed.png` — repeated recovery actions.
- `dashboard-guest-proposed.png` — implied a signed-out Dashboard; signed-out account access returns to Home/sign-in instead.
- `dashboard-search-proposed.png` — misrepresented a full-search mock as the signed-in app and omitted working dashboard context.
- `dashboard-signed-in-mobile-proposed.png`, `dashboard-signed-in-proposed.png` — account-card-first concepts, not the workflow-first Dashboard the user requested.
- `guide-article-proposed.png`, `guides-proposed.png` — placeholder or incomplete guide content and inaccurate coverage.
- `home-free-mobile-proposed.png`, `home-free-search-proposed.png`, `home-mobile-proposed.png` — overfilled/composite home concepts with extra promotional/sample content; superseded by a single limited search.
- `legal-layout-proposed.png`, `privacy-mobile-proposed.png` — generated placeholder legal text/headings; actual documents must appear as selectable source text.
- `pricing-mobile-proposed.png`, `pricing-proposed.png` — contain unsupported plan claims/features and are too large as a pricing target.
- `search-empty-proposed.png`, `search-error-proposed.png`, `search-loading-proposed.png` — invented search data/status presentation or duplicate error content; current state renders are the reference.
- `signin-proposed.png` — static auth rendering does not match the provider-controlled sign-in flow.
- `trust-mobile-proposed.png`, `trust-proposed.png` — unsupported takedown action or abbreviated limitations.

The four kept references are the user-provided approved images, not generated product screenshots. The generated-image folder is outside the ZIP and is left intact; only the review pack's active reference set is curated.

## Current render captures

Use the dated captures linked from `index.html` to review the implemented proposal. Simulated account and provider states are labeled in their folder notes and must not be read as real user data or successful real search results. A screenshot proves only the captured viewport and state; it does not establish keyboard, screen reader, zoom or functional behavior.

## Still open

The complete signed-in workflow audit, broad responsive and accessibility verification, and browser review of real sign-in and paid states remain incomplete. Do not call the redesign polished or deploy it until those checks and the user's review are complete.
