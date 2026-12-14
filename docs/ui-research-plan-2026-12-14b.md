# UI research + plan — ArchiveCheck (2026-12-14b)

Research only. No code changes in this pass. Audited `web/index.html`
(search), `web/dashboard.html`, `web/site.css`, `web/console.js`,
`web/modes.js`, `web/arquivo.js`, `web/licence.js` as on disk
2026-12-14 ~15:21 EST (dashboard was being edited concurrently —
analytics card / evidence sample link disappeared mid-audit; see §6.1).
Prior passes: `docs/ui-global-research-2026-12-14.md`,
`docs/ui-redesign-v2-2026-12-14.md`, `docs/copy-audit-2026-12-14.md`.
Standing rules honoured throughout: no data-source names in public UI
(present as ArchiveCheck's own index), plain copy, no CLI, account-first,
free tier = 10 captures / 2 networks shown / last-2-years.

## 1. Verdict in one paragraph

ArchiveCheck should look and behave like a **search engine first, a
dashboard second** — one big query box, scope controls attached to it,
results as a dated list, everything else progressive disclosure. The
current build already has the right bones (Bootstrap 5.3.9 components,
token-themed 5 brands, segmented search tabs, KPI tiles, skeletons,
no-login-flash). What hurts is not styling, it is **information
architecture**: plan state, upgrade, sample, timing, locks and network
scope are repeated in 3–5 places each with slightly different words, so
every screen reads cluttered and occasionally wrong. Fix = one canonical
component per fact (PlanBadge, UpgradeCTA, SampleLink, LockNote,
TimingNote, ScopeControl), placed once per viewport, state-driven
(hidden when not applicable — e.g. no Upgrade for Studio/admin, no
sample link in the footer of every page). No framework change: keep
Bootstrap + `site.css` tokens, borrow shadcn/Linear/Stripe *language*,
Material 3 / HIG *behaviour*, TailAdmin *dashboard layout*, Figma
*token/component discipline*.

## 2. What the references actually say (2026)

### 2.1 Figma (design-system discipline, not a look)
2026 Figma kits/systems (Untitled UI, shadcn-for-Figma, TailAdmin Figma
kit, AlignUI) converge on: **Variables first** (primitive → semantic,
modes for light/dark/brand), Auto Layout everywhere, components with
variants + properties + slots, published library as source of truth,
linter flagging hard-coded values. Takeaway for a no-build static site:
mirror that in CSS — semantic custom properties only (`--bg/--card/
--text/--muted/--accent/--line/--ring`, already in `site.css`), one
radius scale (8/12), one spacing scale (4/8/12/16/24/32, already
`--space-*`), components defined once and reused, brand = mode swap
(already `data-brand`). Do **not** buy/import a kit or add Tailwind/React
to chase it; the discipline is the point. Sources:
https://www.pegasusdesignsystem.com/blog/figma-design-system ,
https://diversekit.com/blog/figma-dashboard-ui-kits ,
https://feed.muz.li/best-figma-ui-kits-and-design-systems-for-2026/

### 2.2 Material Design 3 (search behaviour)
M3: if search is the primary action, the search bar is **persistent,
prominent, at the top**, and focused search is a standalone destination;
filter chips narrow results *below* the bar; segmented/connected buttons
= one choice among views; one filled button per area (emphasis order
filled > tonal > outlined > text); 48dp targets; cards don't nest;
navigation bar 3–5 destinations on compact, rail/drawer larger.
https://m3.material.io/components/search/guidelines
ArchiveCheck translation: Search is the product → query box is the hero,
tabs are scope, chips filter results, exactly one filled CTA per card.

### 2.3 Apple HIG (search placement + scope)
HIG (incl. WWDC26 Liquid Glass search): search field = leading icon +
placeholder stating scope + clear button; **scope bars/tokens** narrow a
search and live *in the results area under the field*, not on a separate
screen; tab-bar apps get one primary Search tab/landing; don't restyle
core search affordances for brand. 44pt targets, hierarchy before
decoration. https://developer.apple.com/videos/play/wwdc2026/292/ ,
https://appguidelines.com/human-interface-guidelines/version/38/search-fields/
Translation: placeholder must say what is searched ("Handle, post URL,
or keyword"), scope (network/date/plan limits) sits attached to the box
and reappears as removable tokens/chips over results.

### 2.4 shadcn/ui (token + component language)
Semantic background/foreground token pairs (`background/foreground`,
`card/card-foreground`, `primary/primary-foreground`, `muted`,
`border`, `ring`, `sidebar-*`), one `--radius`, quiet borders, muted
hierarchy, skeleton loading, dashboard-01 block (sidebar + KPI row +
chart + table). It is React+Tailwind+Radix — **adopt the language, not
the stack** (prior pass already concluded this; still true).
https://ui.okayok.ai/docs/theming

### 2.5 Bootstrap 5.3.9 (the actual component layer — keep)
Already vendored and used: navbar, nav-pills, accordion, badge
(`text-bg-*`), progress (striped/animated), placeholder skeletons,
breadcrumb, pagination, table-hover, form-select/control/check.
Rule going forward: **use a Bootstrap component before inventing CSS**;
custom CSS only for tokens, brand theming, search hero, KPI tiles,
result rows. Bootstrap 6 alpha: no (unchanged from prior pass).

### 2.6 TailAdmin (dashboard layout only)
Sidebar groups + icons, topbar with quick actions, breadcrumb, KPI
cards with %/status badge, statistics chart + radial **target gauge**,
recent-items table, collapsible sidebar, Figma+code parity.
https://tailadmin.com/blog/tailadmin-v2 ,
https://colorlib.com/wp/dashboard-design-examples/
Translation: dashboard = KPI strip → chart/target row → recent table.
But TailAdmin is an *admin* template — ArchiveCheck users are not
admins; strip anything that smells internal (see analytics, §6.1).

### 2.7 Linear / Stripe (calm density, state-driven CTA)
2026 SaaS consensus from Linear/Stripe/Vercel: quiet chrome, hairline
borders, one accent, 8px spacing, **one primary CTA per account state**
(changes with state, not role), progressive disclosure (4–6 KPIs above
fold, detail one click away), empty states teach + one next action,
skeletons over spinners, tables/recent activity first.
https://www.aydesign.ai/blog/saas-dashboard-design-best-practices-2026 ,
https://gummble.com/blog/how-to-design-saas-dashboard
Translation: Upgrade is a *state*, not furniture — show it only when an
upgrade exists and is relevant; empty dashboard/search states get one
message + one action, not five links.

### 2.8 Aggregator positioning — "Xarchive" pattern + Kwebby guide
No single canonical "Xarchive" product surfaced; the pattern across
2026 deleted-post tools (PeekVault Twitter Archive, Weir, twitr.sh,
Circleboom) is consistent and is the positioning to copy/beat:
- **One input**: a handle *or* a post link. No source picker, no
  archive names. ("Type an X handle… newest first, deleted marked,
  open dated snapshots" — https://peekvault.com/twitter-archive ;
  "paste the post link, we find archived copies" —
  https://weirapp.io/blog/see-deleted-tweets .)
- **Merged, deduplicated, dated timeline** across domains/archives,
  grouped by post, each row: post date, capture date, preserved text,
  status (live / no longer on X / unknown), snapshot link.
- **Honesty as the differentiator**: a capture list ≠ proof of
  deletion; not-found ≠ never existed; login-walled/partial snapshots
  labelled partial. Most "deleted tweet finder" sites are, in
  OSINTblogs' words, "a search box placed in front of the Wayback
  Machine" — ArchiveCheck's edge is 14 networks merged + deleted-diff
  + evidence pack, and the UI must say that in one line, not five.
  https://osintblogs.com/posts/how-to-see-deleted-tweets-6-methods-that-still-work-on-x

Kwebby, *Wayback Machine for Instagram* (user-supplied:
https://kwebby.com/blog/wayback-machine-for-instagram/ ) — the user
mental model to design for:
1. Start from **what you want to find** (old profile / particular post /
   own deleted content / private content) — i.e. intent first, then
   exact URL/handle. ArchiveCheck's Handle | Post URL | Keyword tabs
   map to this, but labels must speak intent ("Check a profile",
   "Check one post", "Search post text"), not mechanism.
2. **Exact address + former username** matter; a calendar/capture entry
   alone doesn't confirm content survived — inspect the snapshot.
   → Result rows must foreground *what is visible* (text/status) and
   one-click snapshot verification, not capture counts.
3. Partial results are normal (login screen, missing photos, blank) —
   label them partial/unknown, never imply completeness.
4. Keep an independent copy (link + date + note) → export/evidence
   pack is the natural upsell moment, after results, not in the header.
5. Never promise recovery; no password-into-a-website scams → trust
   line belongs near search ("Public archived posts only · the person
   searched is never notified"), once.

## 3. Audit — search page (`web/index.html`) vs references

Good already: sticky nav, one hero search card with accent ring,
segmented tabs, Bootstrap form, progress bar + pause/stop/resume,
skeleton, results tabs + facet chips, locked teaser stack, accordion
below fold, identical footer, no-login-flash auth skeleton.

Gaps vs §2:
1. **Three competing headers before the query box**: H1 + sub + muted
   line, then meta-row (plan badge + Sample + Upgrade + auth skeleton),
   then card H2 "Search the archive". Search-engine pattern (M3/HIG/
   aggregators) = one headline, one line, query box. Plan/sample/
   upgrade in the hero steal the primary action's weight (Linear rule:
   one filled CTA per area — currently Search + Upgrade + Sign-in all
   compete).
2. **Scope is scattered**: network select + All-networks checkbox
   (Handle tab), date range + lock note (below tabs), limit (Advanced
   details), plan limits (meta-row badge, checkbox label, advanced
   paragraph, pricing accordion — 4 copies). HIG scope-bar rule says
   scope attaches to the field and echoes over results as chips.
3. **Keyword tab is a trap** (§6.9): it looks like a standalone search
   mode but secretly requires network+handle from another tab.
4. **Timing/privacy/limits crammed into one muted sentence** under the
   button (§6.8), plus per-network timeout jargon.
5. **Results table** has a useless "Source = ArchiveCheck" column
   (copy-audit #1), no preserved-text-first row design (aggregator
   pattern §2.8), status semantics buried.
6. Below-fold: How-it-works steps + pricing accordion + account
   accordion repeat header claims. Keep, but shorten to one accordion
   or three steps only; pricing detail lives on Pricing.

## 4. Audit — dashboard (`web/dashboard.html`) vs references

Good already: breadcrumb, topbar quick actions, KPI tiles, statistics
sparkline, evidence target, billing card, account card with skeleton,
cloud packs, recent-searches table, identical footer.

Gaps vs §2:
1. **Order is wrong for a user**: KPIs → Statistics/Evidence → Billing
   → My account → Cloud packs → Recent searches → (was) Analytics.
   TailAdmin/Stripe order = plan state + next action → usage → recent
   activity → account/billing settings last. Account/billing are
   settings; recent searches are the product.
2. **Plan state is stated 4+ ways** (tier badge, linked-tier line,
   subscription line, pass line, usage-note, KPI sub-labels) with
   raw tier slugs leaking ("Plan on this account: studio.",
   "Subscription: pro (monthly) — active.", "Starter caps") — §6.2.
3. **KPI tiles mix usage with limits**: Searches (usage) beside
   Captures/Text-fetches/Seats (limits, labelled "(cap)"/"included").
   Stripe rule: KPIs = what happened / what's left; limits belong in
   the plan card. Admin shows Studio caps as if capped — §6.3.
4. **Internal-feeling cards**: "Log a pack I built elsewhere" +
   paragraph, "Analytics — what we track" (§6.1), fake pagination
   (Previous/1/Next all disabled) on history.
5. Three topbar actions (New search / Research tools / Upgrade) with
   Upgrade shown even to Studio/admin — §6.6. No persistent
   back-to-search affordance once scrolled — §6.4.

## 5. Proposed clean layout

### 5.1 Search page — search-engine layout
```
[nav: wordmark | Search Pricing Research Guides Trust | My account]
        What did they post — and what did they delete?     (H1, once)
        Archived + deleted posts from 14 networks, one dated list.
   ┌────────────────────────────────────────────────────────┐
   │ [Check a profile | Check one post | Search text ·Pro]  │ scope tabs
   │ Network [X/Twitter ▾]  Handle [@jack________]  [Search]│ one row (desktop)
   │ ☐ All 14 networks        Dates [Any time ▾]  ⚙ More    │ scope row
   │ Free: 10 captures · 2 networks shown · last 2 years  ⓘ │ plan line (once)
   └────────────────────────────────────────────────────────┘
        Public posts only · nobody is notified · See a sample report
   ── results (same card expands / replaces hero card) ──
   42 captures for @jack · X · 2024–2026   [chips: All|Deleted|Live|Year▾]
   [row: date · preserved text… · Deleted · Open snapshot]
   🔒 18 more on 5 networks — Starter shows 7, Pro all 14  [Upgrade]
   [Download CSV] [JSON 🔒] [Evidence pack · Studio]
   ── below fold ──  How it works (3 steps) · Pricing teaser (1 line + link)
[footer: brand line | Search Dashboard Pricing Research Guides Trust | legal]
```
Rules: query box above fold on mobile (H1 shrinks, meta-row gone);
one filled button (Search); plan line is *text with one link*, not
badge+2 buttons; sample is a quiet text link under the box (and in
empty/error states), not a header button + footer link; dates default
to a plain preset select (Last 2 years / All time 🔒 / Custom…) with
custom revealing the two pickers; Advanced-limit details removed —
limit = plan limit, stated in plan line, editable only in Research.

### 5.2 Dashboard — user layout (not admin)
```
[nav …]  Dashboard                         [New search] (only primary)
         Studio plan · renews 2027-01-14 · Manage billing   (plan line, once)
[KPI: Searches this month][Captures found][Reports left][Credits]
[Recent searches table ………] [Evidence packs / target gauge]
[My account: email, seats, sign out] [Billing]   (settings row, last)
```
Upgrade appears only as a contextual card/line when plan < Studio and
never for admin; analytics card deleted (privacy/trust pages own it);
history pagination real or absent; "log a pack elsewhere" demoted to a
text link inside Evidence card.

### 5.3 Page organization (whole site)
- **Search** (`/`): the product. Hero search, results, how-it-works,
  one-line pricing teaser.
- **Dashboard**: plan + usage + recent + packs + account/billing.
- **Pricing**: plans, passes/trial, compare table, FAQ. The *only*
  page that explains limits in full; everywhere else links here.
- **Research tools**: batch, deleted-diff, citations, evidence pack —
  power tools, gated skeleton, same scope components as search.
- **Sample report**: format demo; linked from search empty/error
  states + pricing + guides, **not** every footer/header.
- **Guides / Trust / Terms / Privacy**: content shell, one CTA
  ("Search free") at end, analytics disclosure lives in Privacy/Trust.
- Footer (identical everywhere): brand line, Search/Dashboard/
  Pricing/Research/Guides/Trust, operator + Terms/Privacy. Sample
  removed from footer (see §6.5) — if footer identity tests require
  it, keep footer but drop header/dashboard sample buttons instead;
  either way: **one** sample entry point per page.

## 6. The nine mapped issues — diagnosis + fix

### 6.1 Analytics section misplaced
Was: dashboard card "Analytics — what we track… Cloudflare Web
Analytics… currently off. Sales come from Stripe." That's operator
information on a customer dashboard (TailAdmin-admin smell); users
can't act on it, and "currently off / sales from Stripe" reads
internal. Already duplicated correctly in `privacy.html` + `trust.html`.
Fix: **delete from dashboard entirely** (appears already removed in
concurrent edit — verify + add regression test that dashboard has no
analytics card); keep one plain line in Privacy/Trust. If John wants
operator analytics, that's Cloudflare/Stripe dashboards, not product UI.

### 6.2 Plan-state copy wrong
Symptoms in code: raw slugs (`eff` printed verbatim, `sub.tier`,
`pass.tier`), "Starter caps" (jargon copy-audit banned), badge says
"Studio plan · 25000 captures/search · 14 networks shown" even for
admin/pass/trial where the *source* of the plan matters, and 4 places
restate it. Fix: one `PlanState` component + one copy table, rendered
once per page (search plan line; dashboard plan line):
- Free: "Free plan — 10 captures per search, 2 networks shown, last
  2 years." + Upgrade link.
- Trial/pass: "Free trial (Starter limits) until 21 Dec — then back
  to Free. Nothing renews." / "Week Pro pass until …"
- Subscription: "Pro plan — renews 14 Jan 2027." / cancelling:
  "Pro until 14 Jan 2027, then Free." / past-due grace line (keep,
  it's good) with Manage billing link.
- Pack: "Studio pack — 10 evidence reports, 3 left."
- Admin: "Admin access — Studio, full access, no subscription."
Always `tierLabel()`, never slug; always date in plain format; badge
on search shows the same line, not a second formulation.

### 6.3 Admin caps display
Admin (`admin_grant`, Studio, expires 2126) currently: badge shows
Studio caps, KPI tiles show 25000 / 10000 / seats 5 as if limits,
evidence tile was patched to "Unlimited" in concurrent edit, seats
forced to Studio. Half-fixed = inconsistent. Fix: admin state is
**uncapped everywhere or nowhere**: badge "Admin access · Studio ·
full access", KPI tiles show usage only (searches, reports built,
credits) with "not capped" sub-labels, no Upgrade, no lock notes,
no "See pricing" upsells in usage-note. Same component logic as
§6.2 — admin is a plan state, not a tier with big numbers. Test:
render dashboard+search as admin, assert no "cap", no Upgrade,
no 🔒.

### 6.4 Back-to-search
Dashboard has breadcrumb + New search (top only); Pricing/Research/
Sample/Guides rely on nav "Search" link; results state has no
"New search / clear" affordance (user must scroll up / edit fields).
Fix: (a) sticky nav already carries Search — label it consistently
and keep wordmark → `/`; (b) results header gets "← New search"
(clears results, refocuses handle, keeps network/dates); (c) every
non-search page H1 area gets one quiet "← Back to search" text link
(sample already has primary CTA at bottom — move a quiet one to top);
(d) mobile bottom nav (Search/Dashboard/Pricing/Research, per prior
pass) makes Search one thumb-tap from anywhere. HIG: search is a
primary tab, always reachable.

### 6.5 Sample link everywhere
Currently: search meta-row button + footer (every page) + dashboard
evidence card + fail-actions "Load a verified sample instead" +
sample page self-references. Repetition cheapens it and crowds the
hero. Fix: sample = **contextual proof**, shown where doubt is:
under search box as quiet text link, in empty/error states, on
Pricing ("See what a report looks like"), in guides. Remove from
header meta-row, dashboard, and footer (or footer-only if identity
test insists — pick one). Rename consistently "See a sample report"
(page) vs "Load a verified sample" (in-search demo) — they are
different things and currently sound identical.

### 6.6 Upgrade CTA
Currently: search meta-row + dashboard topbar + pricing accordion +
locked teaser + usage-note links, shown regardless of plan (Studio/
admin included), always generic "Upgrade". Linear/Stripe rule: CTA
follows state + moment. Fix: one `UpgradeCTA` component, rules —
hidden for Studio/Bundle/admin; for Free/Starter/Pro label names the
gain at the point of friction ("See all 14 networks — Pro", "Search
all time — Starter", "Keyword search — Pro"); header/dashboard keep
at most one quiet outline "Upgrade" for Free only; primary filled
Upgrade only inside locked teaser / lock dialog. Never two upgrade
CTAs in one viewport.

### 6.7 Free-range lock copy
Currently: "Free: last 2 years · 🔒 All-time range: Starter+" under
dates, repeated in no-results copy (modes.js/render-rows.js:
"widen the range (🔒 all-time: Starter+)") — and it only appears
*after* choosing dates, with YYYYMMDD placeholders. Problems: lock
emoji + plan name with no explanation of what Free *does* get or
what happens if they pick older dates (silent server clamp? error?).
Fix: date preset select makes the lock visible before input —
"Last 2 years (Free)" selected, "All time — Starter+" disabled-with-
link, "Custom range…"; if a Free user picks/types older, inline
note: "Free searches cover the last 2 years, so this starts
14 Dec 2024. Starter searches all time →". No-results copy drops
the lock parenthetical (range already shown as result chip, §5.1).

### 6.8 Timing clutter
Currently one sentence: "Free, no account · single network usually
20–120s · all networks usually a few minutes, slow networks time
out at 90s each · the person searched is never notified" — plus
progress bar, job text, pause/stop/resume, status, notice, skeleton.
Fix: before search, one short line: "Free, no account. Usually
under 2 minutes; all-network checks take longer." Privacy line moves
to trust strip under box (§5.1). During search, progress component
owns timing: "Checking 14 networks… 6 done · about a minute left"
(per-network checklist ticks — aggregator honesty), Pause/Stop as
quiet text buttons, Resume only when paused. No timeout jargon
("90s each") anywhere user-facing; a timed-out network is a result
row state: "Instagram — didn't answer, try again" with retry.

### 6.9 Keyword network confusion
Root cause in code: Keyword is a tab, but `console.js` requires
handle from Handle tab ("Keyword search also needs a handle — add
one on the Handle tab"), `arquivo.js` note explains per-handle
listing covers only X/Bluesky/Mastodon and keyword is
network-agnostic, tab label says Pro but network select disappears.
User model (Kwebby §2.8) = "search post text" is its own intent.
Fix options, pick A: **A. Make Keyword self-contained**: tab contains
Keyword + optional Handle + Network select (All networks default),
helper "Searches inside archived post text. Add a handle to narrow
to one account. Pro plan."; validation inline, never sends user to
another tab. B. Demote keyword to a modifier inside Handle tab
("＋ keyword in post text · Pro") — simpler, matches actual
handle-scoped implementation; choose B if keyword truly cannot run
handle-less. Either way: no cross-tab dependency, no source/coverage
jargon, Pro lock shown on the field with §6.6 CTA, and results chip
echoes `keyword: "twttr"`.

## 7. Component system (build once, reuse everywhere)

Tokens (existing `site.css`, formalise): brand modes ×5; semantic
`--bg --card --text --muted --accent --ink --line --line-strong
--ring --good --warn --bad`; radius 8/12; spacing 4–32; type
28–40/19/16/15.5/14/13; control height 44; focus ring 3px accent.
No raw hex outside token blocks (Figma-linter rule, enforce by test).

Components (Bootstrap base + thin custom class):
`AppNav` (sticky, wordmark, links, My account/Sign in, mobile bottom
nav) · `PageHead` (breadcrumb?, H1, one-line sub, one primary action)
· `SearchBox` (scope tabs, query row, scope row, plan line) ·
`ScopeChips` (results echo, removable) · `PlanLine/PlanBadge`
(§6.2 states) · `UpgradeCTA` (§6.6 rules) · `LockNote` (🔒 + gain +
link, one format) · `SampleLink` (§6.5) · `ProgressChecklist`
(networks ticking, elapsed, pause/stop) · `ResultRow` (date, text,
status pill, snapshot link; partial/unknown states) · `LockedTeaser`
(count + networks + CTA, no leaked rows) · `EmptyState` (one message,
one action, sample link) · `KpiTile` (label, value, sub; usage vs
left, never "(cap)") · `TargetGauge` (evidence reports) ·
`RecentTable` · `Card`/`CardHead` · `Skeleton` (Bootstrap placeholder)
· `Footer` (identical, test-enforced) · `Dialog` (lock/upgrade,
auth). Each component: states documented (guest/free/trial/pass/sub/
pack/admin × loading/empty/error), 44px targets, AA contrast per
brand, reduced-motion respected.

## 8. Implementation order (when code pass is approved)

1. Copy/state layer: `PlanLine` + `UpgradeCTA` + `LockNote` +
   `SampleLink` components + state table + tests (admin/free/Studio
   assertions). Fixes §6.2/6.3/6.5/6.6/6.7 copy in one sweep.
2. Search hero restructure (§5.1): remove meta-row, scope row, date
   presets, keyword fix (§6.9), timing line (§6.8), results header
   with back-to-search + scope chips (§6.4), ResultRow, drop Source
   column.
3. Dashboard reorder (§5.2): plan line, KPI usage-only, recent +
   packs, settings last; delete analytics card (§6.1), fake
   pagination, demote log-elsewhere.
4. Footer/sample de-duplication (§5.3, §6.5); per-page back-to-search.
5. Verify: full test suite, screenshots all 5 brands × desktop/mobile,
   live check search (free + admin), dashboard states, AA tokens.
   Local pass never closes it — live evidence per standing rule.

## 9. Sources
Figma systems: pegasusdesignsystem.com/blog/figma-design-system ·
diversekit.com/blog/figma-dashboard-ui-kits ·
feed.muz.li/best-figma-ui-kits-and-design-systems-for-2026
Material 3: m3.material.io/components/search/guidelines
HIG: developer.apple.com/videos/play/wwdc2026/292/ ·
appguidelines.com/human-interface-guidelines/version/38/search-fields/
shadcn: ui.okayok.ai/docs/theming
Bootstrap: vendored 5.3.9 in `web/vendor/bootstrap/` (components in use)
TailAdmin: tailadmin.com/blog/tailadmin-v2 ·
colorlib.com/wp/dashboard-design-examples/
Linear/Stripe: aydesign.ai/blog/saas-dashboard-design-best-practices-2026 ·
gummble.com/blog/how-to-design-saas-dashboard
Aggregator pattern: peekvault.com/twitter-archive ·
weirapp.io/blog/see-deleted-tweets · twitr.sh/how-to-see-deleted-tweets ·
osintblogs.com/posts/how-to-see-deleted-tweets-6-methods-that-still-work-on-x
Kwebby (user-supplied): kwebby.com/blog/wayback-machine-for-instagram/
Local: web/index.html, web/dashboard.html, web/site.css, web/console.js,
web/modes.js, web/arquivo.js, web/licence.js,
docs/ui-global-research-2026-12-14.md, docs/copy-audit-2026-12-14.md
