# Proposed redesign — review material

Images in `images/` include visual concepts and local implementation previews, not product truth or verified search results. The homepage, compact desktop pricing, legal layout, sample report, mobile pricing and research directions received positive user feedback; all remain subject to the audit below and implementation verification. The explicitly rejected dense pricing concept was removed from this folder.

## Content corrections required before use

- **Mobile pricing:** the generated “Delete or remove posts” row is false. The service does not delete posts; replace the whole invented feature matrix with the current configuration-backed comparison. Verify all prices, billing periods, limits, passes and the bundle against `pricing.yaml` and generated `web/config.js`.
- **Desktop pricing:** “Most popular” is unsupported; use only the configuration-backed featured/recommended designation. Do not use the generated feature matrix as data.
- **Legal:** generated headings, update date and download action are not the repository's legal text. Use all original Terms and Privacy text and links as real selectable HTML; generate the contents from actual headings, and do not add a PDF action without an existing feature.
- **Sample:** the sample's generated status descriptions, placeholder rows and any imagined results are not evidence. Use the existing sample's verified, explicitly labeled example and honest status definitions. Never assert a live deleted verdict for the example.
- **Research:** the generated copy about edited posts and URLs may overstate the feature. Use source descriptions and the actual authenticated Batch, Deleted diff and Citations controls; preserve sign-in gating and plan limits.
- **Homepage:** the image's illustrated deletion status is only a concept. The site must mark examples as illustrative and use source-backed limitations.

## UX and accessibility review gates

Each screen requires desktop and mobile reflow, readable real content, meaningful headings and labels, keyboard and focus behavior, non-color-only state indication, status and errors announced appropriately, no clipped controls, and accurate links. Test the full flow: navigation → search mode → input validation / loading / partial / empty / error / result → retry or sample; guest → sign-in → return; pricing cadence → actual limits → sign-in / checkout availability. Check Terms and Privacy text parity. Compare actual rendered pages and the accepted references; mark proposed states where no capture exists.

The mobile pricing concept is a 1024px-wide generated image despite phone chrome. At an actual 320–390px viewport its three-column plan rows and full comparison cannot be assumed readable; adapt the layout and verify. No image proves accessibility or real behavior.
- **Guides concept:** generated page repeats and omits several actual guide links; use the complete repository index and ten articles, with accurate descriptions.
- **Trust concept:** the cards abbreviate important restrictions and invent a request button and privacy wording. Retain the full source explanations and existing email contact path; do not imply archived posts can be removed by the service.
- **404 concept:** the two Search/back actions are redundant. Preserve the actual recovery destinations and use one clear primary path.
- **Sign-in concept:** actual Clerk behavior and copy may differ. Keep the real provider controls, not a static recreation that accepts credentials.
- **Search-error concept:** duplicates the error, removes the primary search button and makes a guessed cause prominent. Preserve input, real error details, retry and sample options, and partial results where available. Announce status without implying why an operation failed when unknown.
- **Privacy mobile concept:** placeholder bars and generated headings are not legal text. Render the entire actual privacy document as selectable text and make contents navigation usable.

Additional capture review: the signed-in mobile dashboard image wraps the word “Unlimited” into isolated letters and the floating bottom bar covers content. Design must support long values without forced breaking and keep navigation from obscuring content. These screenshots are mocked admin data and must not be treated as paid-plan limits.
- **Signed-in dashboard concepts:** some controls and settings are invented (notifications, direct create-a-pack, account preferences). The real Dashboard search workspace must retain existing functions and plan gating; no new provider or data feature follows from the image.
- **Search loading and empty concepts:** drawn handles, dates, deleted labels and progress bars are illustrative, not actual results. The homepage now requires a simple real free-tier search, with full modes in the signed-in Dashboard; these older state concepts must be revised for that separation.
- **Guide article and mobile trust concepts:** placeholder text, invented links and generated headings are schematic. Use actual article/trust content and real destinations in the final UI.
- **Revised homepage free-search concepts:** "up to 2 networks" is misleading: the Free limit applies to networks shown for an all-networks search, while a single selected network is a separate mode. Use the precise configured behavior and source copy, including the per-network capture limit where applicable. Illustrations remain sample-only.
- **Revised Dashboard search concepts:** the image incorrectly labels Advanced limit as Pro-only and suggests notification/settings features not evidenced by the repository. Use the real plan gates, real controls and actual dashboard sections; do not invent a notification system. Responsive and accessibility behavior require testing.

- **Rejected dashboard mobile concept:** `images/dashboard-search-mobile-proposed.png` was rejected by the user because it does not behave or scale like a real dashboard. The rejected image was removed from the gallery; do not use it as an implementation target.
