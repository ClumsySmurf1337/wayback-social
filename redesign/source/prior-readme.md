# Wayback Social / ArchiveCheck — UX redesign review

**Issue:** [#138 — Old layout screenshots, 2026-12-16](https://github.com/ClumsySmurf1337/wayback-social/issues/138)
**Source branch:** `old-layout-screenshots-2026-12-16`
**Scope:** 122 full-page desktop/mobile captures across six hosts. The issue reports 121/122 captures OK, signed out, at desktop 1280×900 and mobile 390×844. Source images are JPEGs embedded in SVG wrappers; this pack includes the original wrappers and extracted JPEGs.

## Design brief

Redesign the public archive search and supporting pages so a first-time visitor can understand the service, start a free search, interpret its limits, and choose a plan. Keep the five established brand identities and a shared information architecture. Improve the mobile path at 390 px.

This is a design and handoff pack. It does not modify the repository or production pages.

## Overall assessment

The visual system is a useful base: consistent brand tokens, familiar forms, stable page patterns, and a strong ethical line (“Found ≠ guilty. Not found ≠ not real.”). Each product host has its own audience-specific colors and messaging.

The main problems are page structure and state clarity. The search task is surrounded by extra explanatory blocks; pricing repeats limits across cards, a comparison matrix, and offer copy; long report/trust/legal pages stack many equal-weight cards; and some captured tools never get beyond skeleton placeholders. Shared page headings also retain generic ArchiveCheck language on the sub-brand hosts.

## Highest-priority changes

1. **Resolve the sign-in and research skeletons.** Signed-out Dashboard and Research captures show placeholders where users need a usable sign-in state or an explicit, recoverable explanation. A skeleton must not be the final state.
2. **Reconcile pricing before redesigning its copy.** The old screenshot offers trial/passes and subscription labels that conflict with repo `pricing.yaml`, which says Free is the no-charge trial and defines both subscription and one-time prices. Use the YAML as the sole source for amounts, cadence, and limits; remove unsupported screenshot-only offers.
3. **Make the first search the dominant action.** Keep search type and free limits visible, but collapse advanced date/limit controls. Put sample proof beside the form on desktop and below it on mobile.
4. **Reduce pricing choice overload.** Give each plan a distinct value sentence, cadence, core limits, and one action. Move exhaustive comparisons below the cards and make them usable on narrow screens.
5. **Apply brand names consistently.** Preserve each host’s palette, name, and audience, then use them consistently in page titles, headings, footer, and CTA.
6. **Use progressive disclosure for long pages.** Add a contents rail and clear section hierarchy to Guides, Sample, Trust, Terms, and Privacy. Keep material caveats visible and searchable.

## Existing brand system retained

| Host key | Product | Audience / emphasis | Background | Surface | Accent |
|---|---|---|---|---|---|
| apex | ArchiveCheck | General archive search | `#f5f6fa` | `#ffffff` | `#454cd0` |
| app | DeletedProof | Full search console | `#0b111c` | `#131d2c` | `#53dacb` |
| verify | HandleHistory | Dating-profile history | `#0b1727` | `#14243a` | `#91c5ff` |
| osint | PostTrace | Journalists and researchers | `#191423` | `#241e31` | `#d1adff` |
| legal | PastProof | Legal triage and citations | `#191b1a` | `#242925` | `#e3b66c` |
| preview | ArchiveCheck preview | Staging host | `#f5f6fa` | `#ffffff` | `#454cd0` |

The preview host’s floating brand selector is useful in staging; keep it off production hosts.

## Page set reviewed

The 120 core captures cover ten page types on six hosts, each in desktop and mobile form. Two apex desktop extras cover an incomplete search result and a sign-in-modal fallback. See `screen-audit.csv` for one row per capture, `page-redesign-spec.md` for the page treatments, and the screenshot folders for visual evidence.

| Page type | Review summary |
|---|---|
| Home / search | Clear task and ethical framing; simplify the path and make advanced settings optional. |
| Pricing | Repeated information; orphaned bundle; mobile matrix is difficult to scan; reconcile copy with YAML. |
| Dashboard, signed out | Skeleton-only account card; no complete sign-in state to hand off. |
| Sample report | Strong transparency; long, repetitive stack delays the useful report summary. |
| Terms | Long copy in equal-weight cards; add section navigation and reading hierarchy. |
| Privacy | Collection, use, and retention are present but difficult to scan on a long mobile page. |
| Research tools | Skeleton-only capture; intended signed-out experience is not reviewable. |
| Trust & safety | Important ethical lines compete with long blocks of equally weighted content. |
| Guides | Long text-heavy index; shared title says ArchiveCheck on sub-brand hosts. |
| 404 | Clear error and useful links; make Search the primary recovery action. |
| Search results (apex extra) | Bot-check incomplete; not a completed result state. |
| Sign-in modal (apex extra) | Fallback only; live modal behavior was not captured. |

## Generated visual references

Three real PNG homepage concepts are included in `design-references/`: trust-first, editorial, and research-console. They are visual starting points for the ArchiveCheck desktop homepage, not final page-by-page comps. Use the copy-paste prompt in `design-references/GENERATE-MORE-REFERENCES-PROMPT.md` to request matching PNG references for the remaining pages and brand themes.

Open `screenshot-gallery.html` directly for the self-contained contact sheet. Thumbnails are embedded in the HTML; full-size source links resolve after the pack is extracted.

## Evidence limits

Reviewed screenshots and repository guidance: `web/brands.json`, `pricing.yaml`, `docs/layout-plan-v2.md`, `docs/copy-audit-2026-12-14.md`, and `docs/improvement-research-2026-12-14.md`. The issue says signed-in pages were not captured, Clerk sign-in did not load headless, Dashboard is a skeleton, search bot-check did not complete, and the sign-in modal is a fallback. Screenshots do not establish keyboard behavior, focus order, screen-reader output, real loading timing, or WCAG conformance. Verify those in the running app.
