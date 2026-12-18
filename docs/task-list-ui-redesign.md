> SUPERSEDED? (2026-12-15 docs hygiene): likely overtaken by later canon/events — verify before use, do not treat as current. See README.md index.

# Big UI redesign — task list

Goal: one design system across all 5 brands (ArchiveCheck apex,
DeletedProof app., HandleHistory verify., PostTrace osint.,
PastProof legal.) + staging. Keep IDs/hooks JS depends on, no
source names in public copy, account-first (no licence-key UI),
honest states (never fake results/counts).

## Foundations
- [ ] Design tokens in `web/site.css` only: color per brand, type
      scale, spacing, radius, shadow, focus ring; dark + light.
- [ ] Shared chrome: sticky nav, brand switcher, footer, sign-in
      buttons, toasts; one header/footer source for all pages.
- [ ] Components: buttons (primary/ghost/danger), inputs, selects,
      date range, tabs, pills/chips, cards, tables→mobile cards,
      skeleton, progress, modal/dialog, locked teaser, empty state.
- [ ] Icon set inline SVG `currentColor`; no emoji as UI icons.

## Pages
- [ ] Home/search: hero search card, Handle|Post URL|Keyword tabs,
      All-networks, visible From/To (free 2y, all-time Starter+),
      trust strip, pricing teaser, how-it-works, FAQ.
- [ ] Results: single status line, count+date-range header, tabs
      All/Deleted/Live/By network, facet chips, locked stack
      (count only, no locked URLs in DOM), exports, evidence pack.
- [ ] Pricing: monthly/annual/one-time toggle, featured plan,
      passes, credits top-up, comparison table, trial-trap contrast.
- [ ] Dashboard (auth-gated): plan/sub/pass, usage, credits,
      billing portal, cloud packs, history, unlink, sign-out.
- [ ] Research tools (auth-gated): batch, diff, citations, evidence.
- [ ] Trust & safety, guides index + 10 guides, 404.
- [ ] Auth: Clerk modal per-host brand title, visible Continue,
      email-code + password, no Google on prod (staging dev Google
      button is development-instance only — expected, not a bug).

## States (every page/component)
- [ ] Loading (skeleton + real progress, 20–120s honest copy),
      partial results (auto-retry once, then clear warning),
      zero results, error + retry, rate-limited, tier-gated,
      suspended, signed-out, signed-in free/paid, offline.
- [ ] Long handles/URLs, huge counts, undated captures, RTL text.

## Mobile / responsive
- [ ] 320–430px first: nav collapse, search card, table→cards,
      full-width actions, no horizontal scroll, tap targets ≥44px.
- [ ] Tablet/desktop breakpoints; results table columns never cut.

## Accessibility
- [ ] Semantic landmarks, labels on every input, aria-live status,
      focus-visible, keyboard tabs/dialog, contrast ≥4.5:1 both
      themes, reduced-motion, screen-reader result counts.

## Verification per batch
- [ ] Node + pytest green; local serve all pages.
- [ ] Staging E2E (develop.pages.dev) then prod + all 5 variants:
      brand title, search, dashboard gate, pricing, sign-in modal.
- [ ] Screenshot check mobile + desktop vs competitor references
      (docs/competitor-free-search.md, layout-plan-v2.md).
- [ ] No source names / CLI mentions / demo / key fields in UI.
