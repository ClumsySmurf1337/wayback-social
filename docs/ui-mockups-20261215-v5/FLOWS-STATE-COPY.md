# ArchiveCheck v5 — flows, scenes, state matrix, copy ledger (2026-12-15)

JTBD: "When I need to know what a public profile posted or deleted, I want
one search across all 14 networks, so I get a dated list with preserved
text and snapshots I can cite — without picking archive sources."
One primary action per scene. Mockups numbered in flow order, home first.

## Scenes / flows
A Signed-out (value → account): 01 Home (search first, sample beside it,
  networks, how-it-works, use cases, plan strip, FAQ) → free search →
  limited results teaser → 02 Pricing (cards → compare table → passes →
  FAQ) → 03 Create account (email+password ≥8, no username; sign-in link
  top) → dashboard. Header every signed-out scene: Pricing/Guides/Trust
  left-of-auth, Sign in + Get started right. No dashboard tabs, no bottom nav.
B Signed-in (landing → task → evidence): sign-in → 04 Dashboard landing
  (KPI, activity, usage, recent searches table, evidence packs; no pricing
  in search/nav, no login flash — shell renders signed-in or loading) →
  05 Search/results (handle/URL/keyword-no-network, all-14 default, date
  range, status filters, unique-post grouping, coverage didn't-answer,
  snapshot/evidence actions) → evidence pack / account via sidebar (≥1024)
  or bottom nav (<768: Dashboard/Search/Evidence/Account).
C States: 06 State sheet (loading skeleton, empty, partial, error+retry,
  locked-by-plan free, admin uncapped) — same components, distinct states.

## State matrix (pruned: identity×entitlement×data; env/host = token swap)
| State | Home | Pricing | Auth | Dashboard | Results |
|---|---|---|---|---|---|
| Signed-out | free search+sample | full | sign-up/in | — redirect home | limited teaser |
| Auth-loading | header skeleton, no Sign-in flash | same | spinner on submit | shell skeleton | shell skeleton |
| Free | free limits line only here/pricing | current-plan badge | — | usage caps shown, upgrade in account area only | 10 captures/2 networks/2y, locked rows |
| Starter/Pro/Studio | signed-in header → Dashboard | current-plan badge | — | caps per pricing.yaml | keyword Pro+, batch per plan |
| Pass/trial/past-due/ended | as entitlement resolves server-side; ended→free copy, past-due grace banner in account only | | | | |
| Admin | Dashboard link | no upgrade push | — | Unlimited everywhere, no caps/upgrade/no-plan | uncapped, all networks |
| Data: loading/empty/partial/error | skeleton / "no captures found + broaden" / didn't-answer≠0 + retry those / error what+why+retry, input preserved | | | | |
Pruning recorded: host×brand is accent/tagline token swap (same layout);
viewport axis rendered 320/390/768/1024/1440; landscape/zoom = reflow check
at build. Keyword needs no network/handle. Unknown ≠ deleted ≠ live.

## Copy ledger (canonical label → placement; nowhere else)
- Tagline "Check the archive before you trust the profile." → home only.
- Sample report → home only (+ its own page). Free-limit copy → home free
  line + pricing + free-state results/dashboard only; never admin/paid.
- Upgrade copy → free state only. Timing/launch-pricing → pricing only.
- Analytics copy → Terms/Privacy only (not in mockups). No upstream names,
  no source picker, "ArchiveCheck index", "View snapshot" own viewer.
- Footer identical all scenes: ArchiveCheck · Operated by Northforge Labs
  LLC | Pricing Guides Trust Terms Privacy. Signed-in: Pricing footer-only.
- Prices/caps from pricing.yaml: Free 10/2net; Starter $9/mo 250/7;
  Pro $19/mo 2,500/14 keyword; Studio $49/mo 25,000/14 evidence 10, seats 5;
  annual $90/$190/$490; Bundle $59 one-time. Passes on pricing only.

## Acceptance (Given/When/Then, mockup-level)
- Given signed-out at any width, home search + Get started are in first viewport.
- Given pricing, a buyer compares 4 plans in one table without horizontal page scroll (table scrolls internally on compact, first column fixed).
- Given admin dashboard, no cap/upgrade/no-plan text anywhere.
- Given partial results, didn't-answer count is shown, never as 0 results.
- Given any scene, zero upstream names/links; footer identical.
