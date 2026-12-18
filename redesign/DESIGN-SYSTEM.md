# ArchiveCheck redesign system — working specification

The approved homepage reference is `source/approved-homepage-reference.png`; the earlier pack is retained alongside the worktree; its audit and notes are in `source/`. It is a visual reference, not authority for product copy, verdicts or prices. Pricing concepts are proposed, and generated text and badge claims are not authoritative.

## Sources of truth

- One shared implementation; `web/brands.json` and the existing brand synchronization and host middleware provide each brand's name, copy, accent, ink, background, surface, text and muted colors. Do not create a second brand map.
- `pricing.yaml` and the existing generated `web/config.js` provide amounts and limits; render using existing pricing logic. Existing Terms and Privacy are the source for legal text; do not summarize, rewrite or hide them.
- Use the real UI and its documented states; all sample content must be explicitly illustrative and no new search results are asserted.

## Shared visual language

- Desktop: horizontal navigation, aligned wordmark, page links and account controls. Main content uses a centered, fluid container with wide margins; the search form and illustrative explanatory panel share a two-column grid and collapse to one column on small screens.
- Surfaces are flat, white or host-defined surface color, with a subtle border, restrained corner rounding, and no decorative excess. A calm background and host accent follow the reference; other hosts retain their configured dark backgrounds and color tokens.
- Typography: legible sans-serif, confident dark headings, 16px minimum body/form text, strong labels and comfortable line height. Long documents use a narrow reading measure with all sections visible. Do not use the screenshot's generated text as legal or product copy.
- Spacing follows a 4px base: 4, 8, 12, 16, 24, 32, 48. Use fluid outer gutters, consistent alignment and whitespace; cards and rows should be compact rather than oversized.
- Buttons, fields, tabs, disclosures and dialogs must support keyboard access, visible focus, selected/disabled/error states and accessible labels. Minimum 44px target where practical; respect reduced motion. Table overflow must be contained and discoverable.
- Pricing: four concise plan summaries, separate bundle and complete comparison. Cadence controls must actually change configured prices and labels. Preserve source-supported passes and top-up if current configuration enables them. Generated “most popular” and generated feature matrix are not evidence of actual plan features.
- A proposed mobile layout stacks content and retains all navigation behind a functional menu. All uncaptured states are labeled proposed in the coverage report, not represented as live data.

## Review gates

Verify host variants, keyboard navigation and focus, 320/390/768/1280 widths, legal content parity, pricing synchronization, loading/empty/error/partial/locked search, signed-out state, all links, readable comparison and no unintended page-level overflow. Compare screenshots against the approved reference and page-specific concepts, then record limitations and discrepancies.
