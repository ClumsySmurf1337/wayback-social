# Proposed redesign review pack

This pack separates approved visual inspiration from rendered implementation previews. Approved images communicate a visual direction only. Repository source remains authoritative for legal content, product copy, prices, limits, features, brand identity and behavior.

- [Approved visual reference audit](REFERENCE-IMAGE-AUDIT.md)
- [Ordered page review](../PAGE-REVIEW-ORDER.md)
- [Design and usability audit](DESIGN-AUDIT.md)
- [Mobile audit](MOBILE-REFERENCE-AUDIT.md)
- [Flow matrix](USER-FLOWS.md)
- [Page inventory](PAGE-DESIGNS.md)

Latest rendered captures and caveats are grouped under `captures/` and linked from [the preview gallery](index.html). Signed-in captures use simulated test state and local provider failures unless their capture README says otherwise. They are not real users or real archive-search results.

Current review status: **local UI proposal ready for owner review; integration verification remains open**. The 21 December 2026 browser sweep passed 575 checks: 560 page/state/flow cases and 15 server-rendered brand checks across 320/390/768/1280px and five brand themes. It found and fixed 320px Dashboard overflow; the redirect wait was stabilized before the full passing rerun. Live Clerk return/error cases, billing/services, screen-reader review, real browser zoom and deployed preview verification remain open. See the design audit and coverage checklist for exact gaps.
