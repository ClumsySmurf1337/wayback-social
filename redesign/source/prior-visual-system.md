# Visual direction and component rules

## Direction

Keep the established brand palettes and improve hierarchy around them. `design-preview.html` demonstrates a compact branded header, plain-language value statement, focused search panel, sample proof beside the task on desktop, and a shorter mobile path. Pricing has an explicit cadence choice and uses repository price values.

The preview is offline concept only; it does not call the search API or authenticate.

## Tokens and layout

Use each theme’s current background, surface, text, muted, accent, and ink from `web/brands.json`. Preserve the focus ring and status colors unless code-based contrast checks show a problem. ArchiveCheck is light; DeletedProof, HandleHistory, PostTrace, and PastProof use their existing dark palettes.

Suggested shared values:
- Main content max width 1120 px; prose width 70ch.
- 8 px spacing rhythm; 16–24 px card padding.
- 8–12 px corner radius; reserve elevation for the main task.
- Body text 16 px or larger; captions 13–14 px for secondary metadata.
- Controls at least 44 px tall; 3 px visible focus outline with offset.

## Components

- **Navigation:** wordmark, primary routes, account action; mobile menu has correct expanded state and visible focus.
- **Search type:** semantic tablist with keyboard behavior and selected state. Labels remain visible.
- **Search form:** labels above controls, one main input, network field, dates in advanced disclosure, real plan limits, one full-width primary action on mobile.
- **Result status:** text plus icon/pill, never color alone. Distinguish archived, live, deleted, unknown; unknown never implies deleted.
- **Pricing card:** audience, cadence, price, short differentiators, limit, CTA; data comes from canonical YAML.
- **Long-form content:** title, updated date, contents navigation, clear heading levels, readable width, contact links.
- **Loading / error:** use skeleton only during expected short loads; then progress or recoverable error. Preserve partial output.
- **Empty state:** explain what happened and suggest a next action; no fake totals or hidden real rows.

## Responsive and accessibility QA

At 760 px and below, use one content column and full-width primary actions. At 390 px, pricing comparison must use labeled stacked rows or an explicitly scrollable table with a visible cue. Validate at 360 px too.

Screenshots do not prove accessibility. Verify tab order/focus, keyboard behavior for nav/tabs/disclosures/modal, screen-reader labels and status announcements, contrast in all five themes, no horizontal overflow at 360/390 px, 200% zoom, reduced motion, target sizes, and accessible table relationships.
