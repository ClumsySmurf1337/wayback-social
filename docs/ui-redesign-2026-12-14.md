# ArchiveCheck UI redesign — 2026-12-14

John: UI needs cleaner, better components. Audit + research + spec.
No competitor assets/copy/layouts copied — generic patterns only.
Sources read 2026-12-14: deletedtweetsfinder.com, socialcatfish.com,
Hunchly/ProofSnap pages, Wayback timeline pattern, Material 3
(search, breakpoints), Apple HIG tips, WCAG 2.2 AA. OSS references:
shadcn/ui (MIT), Radix Primitives (MIT), Open Props (MIT), Lucide
(ISC/MIT) — behaviour/token models only; ArchiveCheck stays vanilla
no-build, system font, one stylesheet.

## Audit (current, quantified)

18 pages (index, pricing, dashboard, research, sample, trust, 404,
guides index + 10 guides), `site.css` 381 lines/~207 rules, 5 brand
palettes token-swapped, AA contrast test-enforced. Structure is
sound; clutter is component-level:

1. **Hero stack (index):** h1 + sub + muted paragraph + tier pill
   row + sample row + auth row = 6 stacked blocks before search.
   Competitors: one input, trust points under it, proof/sample one
   line. Fix: merge tier/sample/auth into one meta row.
2. **Inline styles:** 32 in top-level HTML — `margin-top:0` ×15,
   `width:100%` ×5, `overflow-x:auto` ×5, one-off nav/footer/sample
   CTA styles. Components exist but pages bypass them.
3. **Button system:** `.btn`/`.btn2` only; no size variants, no
   link-as-button, no danger/ghost; sample CTA hand-rolled inline.
   JS generates 42 innerHTML UI chunks with ad-hoc classes.
4. **Cards:** one `.card` for everything (search, steps, pricing
   teaser, dashboard panels) + `.plan`, `.trial-strip`, `.limits`,
   `.research-summary`, `.locked-stack` — five near-duplicate
   bordered-box variants, same padding/shadow everywhere = flat
   hierarchy, heavy shadows on every card.
5. **Density:** no spacing/type tokens; values scattered
   (8/9/10/12/14/16/18/22px). Comfortable everywhere; results
   table 13px cramped yet cards airy.
6. **Nav mobile:** Sign in hidden ≤640px (conversion loss);
   6 links wrap to 2 rows. HIG/M3: keep primary action visible.
7. **Results:** capture table, not post cards; no timeline header;
   status pill exists but rows lead with date/URL. Competitor
   standard: status badge, text, media, dates, citation.
8. **Pricing:** toggle + cards good; trial strip is a wall of text;
   compare table dense; renewal terms buried in paragraph.
9. **Dashboard:** generic account page, not case/pack library;
   usage stats no meters/reset dates; history table no filter.
10. **Research:** three tools stacked, spacer `<label>&nbsp;</label>`
    alignment hacks, checkbox inline styles.
11. **Guides/sample/trust:** narrow variant inconsistent; sample
    table not card-ified on mobile (only #results is).

## Component system (target)

Tokens (semantic, brand swaps colour only):
```
--space-1..8: 4 8 12 16 24 32 48px
--text-xs/sm/base/lg/xl/2xl: 12 14 16 20 24 32px (h1 clamp 30-44)
--radius-s/m/l: 8 12 16px; --control-h:44px (HIG; M3 48 where room)
--surface/--surface-2/--border/--border-strong (existing brand vars)
density: comfortable default; compact only results/dashboard toggle
```
Components (one class each, variants by modifier):
- Button: `.btn` primary, `.btn2` secondary, `.btn-ghost`,
  `.btn-sm`, `.btn-block`, `a.btn` link-button. 44px min target.
- Card: `.card` (flat, border, no shadow), `.card-raised` (search
  hero + featured plan only), `.card-inset` (trial/limits/summary
  merge: left accent bar). Kill duplicate box variants over time.
- Meta row: `.meta-row` pill + links, one line, wraps.
- Table: `.table-wrap` scroll wrapper; mobile card rows generic
  `.table-cards` not #results-only.
- Tabs/chips/pills: existing, tokenised spacing; status pill
  variants good/warn/bad with text never colour-only.
- Form: label/field/help/error group; no spacer labels.
- Progress: per-network checklist (queued/checking/found/none/
  didn't answer), elapsed, Stop keeps partial. No fake %.
- Result card (next batch): status badge, network+handle+posted,
  text expand, media thumb, captured date, snapshot/citation/pack.
- Timeline header: captures/year bars + text summary, click filter.
- Empty/zero state: guidance + sample + widen dates + post-URL.
- Dashboard pack = case card: title, handle, counts, dates, export.
- Pricing card: best-for line, caps, renewal/lapse beside CTA.

## Wireframe specs (plain)

- **Home:** nav (signin visible mobile) → h1+sub → meta row →
  search card (tabs, one row network+handle, broad toggle, dates
  secondary, CTA, trust line under) → results (summary, timeline,
  tabs, chips, cards) → steps → pricing teaser → account.
- **Pricing:** h1+sub → toggle → cards (featured raised) → trial
  strip as 4 mini-cards → compare table → top-up.
- **Dashboard:** plan/usage meters first, packs-as-cases, history
  with filter, billing, account. Left nav desktop later.
- **Research:** tool tabs instead of stacked cards; shared form grid.
- **Mobile ≤640:** single column, CTA full width, filters sheet
  later, sign-in stays, tables→cards, 16px inputs (no iOS zoom).

## Acceptance tests

- No inline `style=` in top-level HTML (test-enforced).
- All interactive ≥40px (44 primary), focus visible, AA contrast
  all 5 brands (existing token test), 320px reflow no h-scroll
  core flows, reduced motion respected.
- Asset version bumped once per batch; branding titles unchanged.
- Search/pricing/dashboard behaviour unchanged (existing suites).

## Shipped in this batch

Token layer, button variants + link-button, flat cards (shadow only
raised/search/featured), meta-row hero declutter, mobile sign-in
kept, inline styles removed top-level, table-wrap, research spacer
labels removed, trial strip mini-grid. Remaining = GitHub issues.
