> SUPERSEDED? (2026-12-15 docs hygiene): likely overtaken by later canon/events — verify before use, do not treat as current. See README.md index.

# UI migration QA audit — 2026-12-12

Static audit only. No code was edited for this report; this file is the only
output. Snapshot taken 2026-12-12 ~11:31 UTC while the brand-token migration
was visibly in flight (`web/brands.json` / `web/branding.js` /
`functions/_lib/brands.js` modified minutes before the snapshot,
`web/site.css` not yet updated to consume the new tokens), so counts and
"not yet wired" findings must be re-checked against the final diff before
acting on them. No live site, browser, screenshot, auth, billing, or search
testing was done — everything below is from the files on disk.

Checklist reference:
`~/workspace/ui-pack/DeletedProof-Full-UI-Brand-Migration-Pack-v2/agent/MIGRATION_CHECKLIST.md`
(all items OPEN in the pack; status below is what the repo already satisfies
vs. what is still missing).

## 1. Route / page / guide inventory

18 HTML files in `web/`: 16 content routes + `404.html` + `nav.html`
(canonical nav fragment, `Disallow: /nav` in robots.txt, not a page).

| Route | File | IDs | Inline `style=` | Notes |
|---|---|---:|---:|---|
| `/` | `index.html` | 54 | 7 | Search console; 30 external scripts |
| `/pricing` | `pricing.html` | 10 | 5 | Plans/passes/topup; 1 inline script + JSON-LD |
| `/research` | `research.html` | 54 | 12 | Batch/diff/citations; 27 external scripts |
| `/dashboard` | `dashboard.html` | 27 | 8 | Account/usage/packs/history; 2 inline scripts; not in sitemap |
| `/trust` | `trust.html` | 0 | 0 | Static policy page |
| `/guides/` | `guides/index.html` | 0 | 0 | Guide index |
| `/guides/find-deleted-tweets/` | guide | 0 | 0 | |
| `/guides/find-deleted-instagram-posts/` | guide | 0 | 0 | |
| `/guides/catfish-check-5-minutes/` | guide | 0 | 0 | |
| `/guides/evidence-pack-for-lawyers/` | guide | 0 | 0 | |
| `/guides/journalist-deleted-claim/` | guide | 0 | 0 | |
| `/guides/brand-monitoring-deleted-posts/` | guide | 0 | 0 | |
| `/guides/archivecheck-vs-waybacktweets/` | guide | 0 | 0 | |
| `/guides/archivecheck-vs-social-catfish/` | guide | 0 | 0 | |
| `/guides/what-the-archive-cant-tell-you/` | guide | 0 | 0 | |
| `/guides/changelog-v1-2-to-v1-5/` | guide | 0 | 0 | |
| `/404` (error page) | `404.html` | 0 | 1 | No nav, no canonical/OG/JSON-LD (correctly `noindex`) |
| `/nav` (fragment) | `nav.html` | 0 | 0 | Canonical copy; every page inlines its own copy |

- Redirects (`web/_redirects`): `/verify`, `/osint`, `/legal` → `/#presets`;
  `/app` → `/#search` (all 302). Clean URLs serve the `.html` pages.
- Sitemap: 19 URLs (15 apex content routes — dashboard excluded — plus the
  app/verify/osint/legal subdomain roots). All 10 guides + guides index listed.
- Internal links: 0 broken `href`s across all 18 files (static resolution,
  clean-URL aware).
- Nav: all 16 pages carrying the topnav are byte-identical once
  `aria-current="page"` is stripped — no nav drift. Footer has 3 variants
  (dashboard local-first line; 11 pages with "Last updated" line; 4 without).
- Brand aliases (5, from `web/brands.json`): apex ArchiveCheck (light
  "studio" theme, bg `#f5f6fa`, accent `#454cd0`), app DeletedProof (dark
  navy/teal `#53dacb`), verify HandleHistory (dark ocean `#91c5ff`), osint
  PostTrace (dark plum `#d1adff`), legal PastProof (dark evidence
  `#e3b66c`). Each now carries `theme{bg,surface,accent,ink,text,muted}`.
- SSR branding coverage gap: `functions/_middleware.js` `HTML_PATHS` covers
  only `/`, `/dashboard`, `/pricing`, `/research` (+ `.html` forms).
  `/trust`, `/guides/*`, and `/404` are never server-rebranded — on alias
  hosts they serve apex title/meta/footer to no-JS crawlers (client
  `branding.js` still fixes the wordmark for JS visitors). Checklist P0/P1
  "host aliases" + "additional routes" are therefore only partially met.

## 2. DOM IDs / hooks

- 145 `id=` occurrences, 137 unique, concentrated in the 4 app pages
  (index 54, research 54, dashboard 27, pricing 10). Trust, guides, 404,
  nav: 0 IDs. No duplicate IDs within any page.
- Repeated across pages (safe, one page per document): `dlg`, `dlgTitle`,
  `dlgBody` (index/pricing/research), `tier-badge` (index/dashboard),
  `turnstile-widget` (index/research).
- `data-*` hooks: 36 occurrences — `data-preset` ×7, `data-search-tab` ×3,
  `data-brand-page` (index); `data-period` ×4, `data-pass` ×4 (pricing);
  `data-osint-tab` ×3, `data-auth-required/guest/signin/signup` (research);
  `data-auth-required` ×7 + signin/signup (dashboard).
- JS side: 112 unique literal ID references (`getElementById` / `$()` /
  `el()` / `#id` selectors) across non-test `web/*.js`. 12 referenced IDs
  exist in no HTML file — JS-created or dead, verify each before renaming
  anything: `auth-signin`, `auth-signout`, `auth-signup`, `checkout-note`,
  `demo`, `licence-clear`, `licence-key`, `licence-status`,
  `licence-verify`, `results-tab-note`, `source-note`, `toasts`.
  (`licence-*` and `demo` look like leftovers of the removed licence-key /
  demo UI; `source-note` is referenced from `console.js`/`modes.js` but the
  element is gone — the hidden `#source` select remains in research.html.)
- 37 HTML IDs have no literal JS reference (anchors, CSS targets, dynamic
  `'osint-panel-' + t` style lookups, or dead): includes the three
  `stab-*`/`tab-*` pairs, `osint-panel-*`, `search`, `presets`, `compare`,
  `topup`, `clear-history`, `history`, `unlink-plan`, `seats-status`,
  `pass-status`, `subscription-status`, `account-*` (dashboard). Do not
  delete on this evidence alone — several are wired from the inline
  dashboard/pricing scripts or by class/data hooks.
- Class hooks used from JS: only `.evidence-pack-btn`, `.nav-wordmark`,
  `.sub` via `querySelector`. Everything else is ID/data driven — good for a
  visual migration, as long as IDs and data attributes are preserved
  verbatim.
- Inline event handlers: 4 `onclick=` attributes, all dialog Close buttons
  (index ×2 incl. `#auth-modal`, pricing, research). No `<form>` anywhere,
  so the many `<button>`s without `type=` (index 15/23, research 19/25,
  dashboard 9/9, pricing 2/9) cannot submit anything today — still worth
  normalising to `type="button"` during the migration before any form is
  introduced.

## 3. Inline style blocks remaining

- `<style>` blocks: **0** in all 18 HTML files. All styling is the shared
  `web/site.css` (243 lines) plus vendor flatpickr CSS on index. This is
  the migration's biggest head start.
- Inline `style=` attributes: 33 total — research 12, dashboard 8, index 7,
  pricing 5, 404 1, guides/trust/nav 0. Almost all are layout one-offs that
  belong in utility classes: `margin-top:0` on card `<h2>`s (×13),
  `overflow-x:auto` table wrappers (×4), `width:100%` on buttons/textareas
  (×5), `width:auto` + `display:inline` on checkbox labels (research ×4),
  dashboard's hand-rolled footer nav (full inline block duplicating
  `.footernav`), 404's centred `<main>`. None carry colours except
  dashboard's footer nav (`color:var(--muted)` — token-safe).
- Inline scripts: dashboard 2, pricing 1 (+ JSON-LD); guides/trust/index/
  research carry JSON-LD only. The dashboard inline script is the account/
  history wiring — it references IDs directly, so dashboard markup changes
  must keep those IDs.

## 4. Hardcoded colours that clash with the light (apex) theme

HTML itself is clean: the only hex in any HTML file is
`<meta name="theme-color" content="#1F9D63">` on 17/18 files (all but
nav.html) — the old evidence green, now wrong for every alias (apex accent
is `#454cd0`; app/verify/osint/legal differ again). It should be set per
brand by the middleware (and `branding.js` fallback), or dropped to the
brand bg.

The clash risk is in `web/site.css`, which at snapshot time is still a
dark-only token set and does not consume the new `--brand-bg/-surface/
-ink/-text/-muted` variables that `branding.js` now sets (only
`--brand-accent` is read, via `--brand`):

- `:root` tokens are all dark: `--bg:#0b0e1a`, `--card:#151a2e`,
  `--text:#eef0ff`, `--muted:#9aa3c7`, `--faint:#6b7396`,
  `--accent:#7c8cff`, `--good:#4ade80`, `--warn:#fbbf24`, `--bad:#e5484d`.
  On apex light bg `#f5f6fa`, `--good` is 1.61:1 and `--warn` 1.67:1 —
  trust-strip ticks, pills, and the Pro badge become unreadable; `--bad`
  is 3.91:1 (fails AA for normal text). Semantic colours need per-theme
  values, not just brand tokens.
- Dark-glass literals that ignore tokens: `.topnav` background
  `rgba(11,14,26,.88)`, `.locked-card` overlay `rgba(11,14,26,.55)`,
  body radial glow + `#search` border/shadow + input focus ring all in
  `rgba(124,140,255,…)` (old indigo), `a:hover{color:#a5b0ff}` (near-white
  on light), `.btn` gradient `#8b9aff → var(--accent)` with white text
  (2.98:1 on `--accent`).
- **White text on brand accent** — `.search-tabs/.results-tabs
  [aria-selected]`, `.facet-chips [aria-pressed]`, `.period-toggle
  [aria-pressed]`, `.badge`, `.btn`, spinner border: all `color:#fff` on
  `var(--brand)`. Fine on apex `#454cd0` (6.57:1) but fails badly on the
  four dark aliases' pale accents: app `#53dacb` 1.71:1, legal `#e3b66c`
  1.88:1, osint `#d1adff` 1.89:1, verify `#91c5ff` 1.80:1. The fix is
  already in the registry: use `var(--brand-ink)` (8.2–8.7:1 on those
  accents). This is the single highest-impact colour fix.
- `.cl-formButtonPrimary{background:#1F9D63 !important;color:#fff}` in
  site.css and the matching Clerk appearance block in `web/auth-ui.js`
  (`colorPrimary`/`formButtonPrimary` `#1F9D63` on `#ffffff`, 3.46:1) pin
  the old green on every alias and fail AA for button text. Both should
  read the brand accent/ink (Clerk variables can be fed from the brand
  registry in `clerkOptions()`).
- flatpickr: index loads `vendor/flatpickr/dark.css` unconditionally, and
  site.css re-themes the calendar from dark tokens. On light apex the
  datepicker will render dark-on-light unless the vendor dark sheet is
  dropped and the calendar is tokenised.
- Not a clash: `web/evidence-pack.js` standalone export HTML uses
  `#ccc`/`#eee` table borders — a print/download document, light by
  design. `web/branding.js` hexes are the generated brand registry itself.
  No other JS file hardcodes colours; JS `.style` writes are only
  `--brand-*` custom properties and progress-bar widths.

## 5. Accessibility gaps

Good baseline: `lang="en"`, viewport, title, meta description on all 17
real pages; exactly one `<h1>` per page; `<main>` everywhere except the
nav fragment; topnav has `aria-label="Site"` and `aria-current="page"`;
`:focus-visible` outline in site.css; `prefers-reduced-motion` honoured;
no `<img>` or inline `<svg>` in any HTML file, so alt-text risk is zero
today (OG image is meta-only).

Gaps, worst first:

1. **No programmatic labels.** `label[for]` count is 0 site-wide. 14
   controls sit next to a sibling `<label>` with no association — index:
   `#network`, `#handle`, `#post-url`, `#keyword`, `#from`, `#to`,
   `#limit`; research: `#batch-lines`, `#batch-limit`, `#diff-network`,
   `#diff-handle`, `#diff-from`, `#diff-to`, `#cite-output`. Screen
   readers get placeholder-only names; clicking the label doesn't focus
   the field. (The 3 checkboxes are correctly wrapped in their labels.)
   Research also has 2 empty spacer labels (`<label>&nbsp;</label>`) used
   for grid alignment. Fix: add `for=` matching the existing IDs — pure
   HTML, no hook changes.
2. **No skip link** on any page; keyboard users tab through the 7-link
   nav + sign-in on every page. Add "Skip to content" targeting `<main>`
   (needs an `id` on main, e.g. `id="main"` — check no JS uses it first;
   none does).
3. **Tabs pattern incomplete (index).** Search tabs and results tabs use
   `role=tablist/tab/tabpanel` + `aria-selected`, but panels have no
   `aria-labelledby`, tabs have no `aria-controls`, and there is no
   roving tabindex or ArrowLeft/Right handling anywhere in `web/*.js`.
   Either complete the pattern or drop the tab roles for plain toggle
   buttons (`aria-pressed`, as research/presets/pricing already use).
4. **Live regions sparse.** Only index `#status` (`aria-live="polite"`)
   and pricing `#pass-note` (`role="status"`) announce updates.
   Research `#batch-status`/`#diff-status`/`#cite-status`, dashboard
   status lines (`#account-status`, `#billing-portal-status`,
   `#seats-status`, `#subscription-status`, `#pass-status`), and index
   `#notice` update silently. Progress bars (`#job-bar`, `#batch-bar`,
   `#diff-bar`) are plain divs — no `role="progressbar"`/`aria-valuenow`.
5. **Heading order.** Pricing jumps `h1 → h3` ("Try before you buy"
   before any `h2`). The shared `<dialog id="dlg">` contains an empty
   `<h3 id="dlgTitle">` on index/pricing/research (filled by JS; empty
   heading in the accessibility tree until then, and the dialog has no
   `aria-labelledby="dlgTitle"`). Index "How it works" steps are `<b>`
   text with no heading at all. Guides and trust are clean `h1 → h2`;
   dashboard `h1 → h2 → h3` (Billing) is correct.
6. **Tables:** 0 `scope=` and 0 `<caption>` across all tables (index
   results, pricing chart, research diff, dashboard history, 3 guides
   with tables). Add `scope="col"` at minimum; the mobile card layout
   hides `#results thead` (`display:none`), removing header context for
   assistive tech too.
7. **Icon-only buttons:** index date-clear `×` buttons rely on `title=`
   only — add `aria-label`. Research `#source` select is
   `aria-hidden="true"` + `tabindex="-1"` but still a focusable form
   control in the DOM; if it's dead UI (see §2), remove it rather than
   hide it.
8. **Contrast (current dark theme):** `--faint:#6b7396` on `--bg` is
   4.14:1 — footer text fails AA. White-on-accent failures per alias are
   in §4. `--muted` on dark is fine (7.73:1); apex `--brand-muted
   #526078` on `#f5f6fa` is 5.89:1, `--brand-text` 12.92:1 — the light
   palette itself is sound once site.css actually uses it.
9. Minor: `#post-url` is `type`less text with `autocomplete="off"` (no
   `type="url"`/`inputmode="url"`); date inputs are numeric text with
   `YYYYMMDD` placeholders and no `aria-describedby` pointing at
   `#date-note`; nav "Sign in" link is `display:none` under 640px
   (dashboard link remains, so not a blocker); `hidden` attribute is used
   consistently for toggled regions (index 11, research 13, dashboard
   13) — keep that pattern in the new UI.

## 6. Checklist status vs MIGRATION_CHECKLIST.md

| Pri | Surface | Status at snapshot |
|---|---|---|
| P0 | Host aliases | **Partial.** 5-brand registry + theme tokens landed in `brands.json`/`branding.js`/`functions/_lib/brands.js`; but site.css doesn't consume `--brand-bg/-surface/-ink/-text/-muted` yet, `theme-color` is still old green everywhere, and SSR middleware covers only 4 of 16 routes. No unknown-host/SSR matrix evidence in repo. |
| P0 | Existing warnings | **Not assessed** (no build/test run in this audit). |
| P0 | Main search `/` | **Preserved so far.** All 54 IDs, 3 search tabs, data hooks intact; risk is visual (light theme + white-on-accent) and label association, not structure. |
| P0 | Search results | **Preserved.** `#results`, results-tabs, facet-chips, locked-stack, CSV/JSON hooks intact; table a11y gaps pre-existing (§5.6). |
| P0 | Research `/research` | **Preserved.** 54 IDs incl. batch/diff/citations panels and auth gates (`data-auth-*`); dead `#source` select + `source-note` reference to clean up. |
| P0 | Dashboard `/dashboard` | **Preserved.** 27 IDs, inline wiring script untouched; footer nav inline styles + silent status regions are the gaps. |
| P0 | Pricing `/pricing` | **Preserved.** Period/pass data hooks intact; `h1→h3` skip and dialog heading are the gaps. |
| P0 | Clerk / account | **Partial.** Brand name already flows into Clerk titles; Clerk colours still pinned old green in both `auth-ui.js` and site.css. No sandbox smoke done here. |
| P0 | Trust `/trust` | **Partial.** Page itself clean (0 IDs, 0 inline styles, good headings) but not SSR-rebranded on alias hosts. |
| P1 | Evidence | **Preserved.** Evidence-pack buttons (class hook) on index/research; export HTML colours are print-safe. |
| P1 | Guides `/guides/` | **Mostly done.** All 11 guide routes exist, in sitemap, 0 broken internal links, clean headings; not SSR-rebranded; 3 guides have unscoped tables. |
| P1 | Additional routes | **Partial.** Inventory complete in §1 (incl. 404, nav fragment, 4 redirects); 404 lacks nav/branding, `/nav` correctly disallowed. No per-route test evidence yet. |
| P1 | Shared UI | **Not done.** One shared stylesheet and identical nav copies are in place, but no light/dark token consumption, no skip link, incomplete tabs/live regions, no 320–1440 screenshot or overflow evidence in repo. |
| P1 | SEO and assets | **Partial.** Canonical/OG/Twitter/JSON-LD on all content pages except dashboard (canonical only, no OG/JSON-LD) and 404 (intentionally bare); per-alias meta only via middleware on 4 routes; favicon/OG image still single static assets; `theme-color` stale. |
| P2 | Optional enhancements | **Not started** (correctly last). |

## 7. Top fixes needed in the HTML pages (priority order)

1. **Wire the brand tokens into `site.css`** (the HTML already loads it
   everywhere): map `--bg/--card/--text/--muted` to
   `--brand-bg/-surface/-text/-muted`, replace every `color:#fff` on
   `var(--brand)` with `var(--brand-ink)`, tokenise the topnav/locked
   overlays, focus ring, `a:hover`, and `.btn` gradient, and give
   `--good/--warn/--bad/--faint` per-theme values that pass AA on both
   `#f5f6fa` and the dark bgs. Until this lands, apex is a dark page
   with a light accent and the four aliases have unreadable selected
   tabs/chips/toggles.
2. **Per-brand `theme-color`** on all 17 pages (middleware + branding.js
   fallback), replacing `#1F9D63`; same pass for Clerk colours in
   `auth-ui.js` + `.cl-formButtonPrimary`.
3. **Associate labels**: add `for=` to the 14 sibling labels (index 7,
   research 7), delete research's 2 `&nbsp;` spacer labels, add
   `aria-label` to the two date-clear buttons. Zero hook risk.
4. **Skip link + `<main id="main">`** on all 16 content pages (and 404).
5. **Fix heading order**: pricing "Try before you buy" `h3 → h2`;
   give `#dlg` `aria-labelledby="dlgTitle"` (index/pricing/research)
   and `#auth-modal` an accessible name; add a real heading to index
   "How it works".
6. **Complete or simplify the tabs pattern** on index (aria-controls/
   labelledby + arrow keys + roving tabindex, or switch to
   `aria-pressed` toggle buttons like the rest of the site); add
   `aria-live="polite"` to research/dashboard status lines and
   `role="progressbar"` to the three progress bars.
7. **Table semantics**: `scope="col"` on all `<th>` (index, pricing,
   research, dashboard, 3 guides); reconsider `display:none` on
   `#results thead` at mobile widths.
8. **Remove dead hooks** after verifying against final JS: research
   `#source` hidden select, `source-note`/`demo`/`licence-*` JS
   references. Keep every other ID and `data-*` attribute byte-identical.
9. **Extract the 33 inline `style=` attributes** into site.css utility
   classes (card-heading margin, table scroll wrapper, full-width
   button/textarea, dashboard footer nav → `.footernav`, 404 centring) —
   optional but cheap while touching every page anyway; also normalise
   buttons to `type="button"` and replace the 4 inline `onclick` dialog
   closers with listeners if CSP tightening is planned.
10. **Extend SSR branding** (`HTML_PATHS`) to `/trust`, `/guides/*`,
    and the 404 page — or explicitly accept apex meta on alias hosts
    for those routes and record the decision; add nav + brand footer
    to 404.html either way.
11. **flatpickr on light theme**: drop unconditional `dark.css` on
    index and tokenise the calendar overrides in site.css; verify the
    datepicker on apex before release.

Release-gate evidence still owed per the checklist (none produced by this
audit): SSR/client/no-JS brand matrix per alias, 320–1440 screenshots,
keyboard/focus walk, sandbox auth/billing smoke, and a re-run of this
inventory against the final migration diff.
