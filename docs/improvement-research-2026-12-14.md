# ArchiveCheck improvement research — 2026-12-14

Scope: competitors (archive-native, people-search, evidence tools),
GitHub/open-source patterns, UI/UX research, and customer feature gaps.
Method: public web search/page text 2026-12-14 + local docs
(`competitor-free-search.md`, `layout-plan-v2.md`, `coverage-audit-2026-12-12.md`,
`connections-audit.md`). No competitor sign-ups/payments/live searches.
Prices are late-2026 reported shape, not quotes — re-check before publishing.

Standing constraints applied throughout: public UI never names data
sources (ArchiveCheck's own index framing); free sources/tiers only until
paying customers; honest partial-results wording; no fake counts, blurred
real rows, theatrical loading, email-before-results, or auto-renew traps;
public archived posts only, found ≠ guilty / not found ≠ not real, FCRA line.

## Executive take

ArchiveCheck's wedge is real and still unoccupied: **one handle, 14
networks, one run + deleted-only diff + batch + evidence export, price
up front, real free results.** No competitor found does multi-network
archive search. The threats are not features — they are (1) search
speed/coverage reliability (broad @jack: 0/14 → 7/14 after CDX retry,
~5 min), (2) first-run proof (competitors show a guaranteed-rich sample
and first deleted post free), and (3) unfinished money/trust plumbing
(key pastes, live $0.50 proof, Resend/R2). Fix those before adding
surface area. UI is now competitive in structure; remaining UI wins are
progress honesty, result readability (text/media/timeline), and
shareable/citable output.

## Competitor landscape

### Archive-native (closest)

| Tool | Shape | Free layer | Paid | Lesson |
|---|---|---|---|---|
| Deleted Tweets Finder (deletedtweetsfinder.com) | X only, username/post URL, merged hosts, live check | Exact archive totals, posts-per-year timeline, **first recovered deleted post in full**, fully unlocked sample account | $4.99 single-account pass (no login), $14.99 5-account, Pro $19.99/mo / $99/yr | Proof-before-pay is the conversion mechanic; per-account pass matches one-off intent better than subscription |
| DeletedTweets.tools | X only | Search + deleted flags + text/photos of 3 most recent deleted | $4.99 account unlock (kept, covers later scans), $9.99/mo | "Unlock covers later scans" = saved-search value without monitoring claims |
| See Deleted Posts (seedeletedposts.com) | X-led, expanding networks | Count, date range, 20 most recent with text, real @USGS demo dated on page | $7.99 7-day pass no renewal, $14.99/mo (checkout not open at read) | Dated real demo + honest JS-empty-capture limits copy builds trust |
| waybacktweets (claromes, OSS) | X only, Python/Streamlit | Everything, free | — | Baseline expectation: date filter, collapse/dedup, HTML/CSV/JSON, resumption keys |

Common competitor features ArchiveCheck should match or beat:
posts-per-year **timeline**, recovered **text + media thumbnails inline**
(not just capture rows), **sample report** fully unlocked, **per-account/
per-report pass** pricing, PDF/Markdown export, keyword-in-results filter,
date/type filters, "fair billing: see real count before paying."

### People-search (Social Catfish / Spokeo / BeenVerified / TruthFinder)

Funnel: search-type tabs → terms/lead interstitial → theatrical staged
loading → teaser count only → price late → cheap trial auto-renewing
~$20–36/mo (Social Catfish trial <$7/3–5d → ~$27–29/mo, image plan
separate; Spokeo $19.95/mo or $14.95/mo 3-month, 100 searches/mo).
ArchiveCheck already beats this on free value and price honesty.
Adopt only: tabbed inputs (done), trust strip (done), never-notified
copy (done). Avoid everything else in that funnel (see constraints).
Gap they exploit that we don't: **reverse image search** and
name/email/phone inputs — both out of scope/ethics for ArchiveCheck;
do not chase. Instead own "what did they post and delete" intent in SEO.

### Evidence tools (Hunchly / Page Vault / ProofSnap)

- Hunchly: passive browse logging, tag/search/report, Free + $169/yr.
- Page Vault: done-for-you collection $199 website / $349 social
  profile, affidavit, quote-only software.
- ProofSnap: $4.99/10 captures one-time, $8.99–28.99/mo, sealed ZIP
  (screenshot, HTML, text, headers/DNS, SHA-256 manifest RSA-signed,
  chain of custody, PDF, optional timestamp anchor), free verifier.
Lessons: (1) evidence buyers pay for **verifiability without vendor
lock-in** — publish a free pack verifier + manifest spec; (2) **chain-of-
custody / methodology page** is a sales asset for legal variant;
(3) one-time capture packs sell; Studio evidence quota should have a
one-time top-up path; (4) affidavit/done-for-you is a service upsell
later, not now. ArchiveCheck packs already have report/csv/json/jsonl/
manifest+sha256/README — gap is verifier, signed manifest, PDF.

## GitHub / open-source patterns

- **waybacktweets** (claromes): CDX collapse strategies
  (urlkey/digest/timestamp:8 = one capture/day), resumption_key paging,
  field options, HTML accordion + pagination. Adopt: collapse/dedup
  control in UI ("one per post / one per day / all captures"), cursor
  paging instead of hard limit truncation.
- **Sherlock / Maigret / WhatsMyName**: username presence across
  300–3,400+ sites, HTML/PDF reports, false-positive handling.
  Adopt pattern only: presence check as a *separate clearly-labelled*
  result type if ever added — do NOT merge live-presence with archive
  captures (different claim). Site-list rot is their known failure;
  our 14-network depth beats breadth claims we can't maintain.
- **Algolia InstantSearch** (OSS): refinementList facets with counts,
  current-refinements chips + clear-all, stats widget (hits + time),
  sortBy, pagination, URL routing of search state. Adopt: facet counts
  (done partly), clear-all, shareable URL state, stats line.
- **Arctic Shift / PullPush** (Reddit archives): live/removed/deleted
  classification, activity histograms. Adopt: per-network activity
  histogram/timeline; Reddit-specific deleted coverage is a known
  competitor strength — evaluate free-source legality/ToS before use.
- **Awesome-OSINT / OSINT Framework listings**: distribution channel,
  not features. PR/listing after prod E2E (already in marketing plan).

## UI improvement research

Evidence base: NN/g response-time limits (0.1s instant, 1s flow, 10s
attention; skeleton 2–10s, determinate progress + estimate >10s, Stop
control, progressive replacement), Algolia facet model, competitor
flows above. Current UI already has: hero tabs, visible date range,
results tabs, facet chips, locked count teaser, progressive broad
rendering, a11y tabs/progressbar/table scope, per-brand themes.

Remaining UI gaps, in order:
1. **Wait honesty at minutes scale.** Broad search is 2–5 min, not
   20–120s. Show per-network checklist with real states
   (queued/checking/found N/none/didn't answer), elapsed + typical
   range, results streaming in, Stop keeps partial results. Never a
   fake percentage. Email-me-when-done only after results exist
   (account feature, not lead capture).
2. **Result cards, not capture rows.** Customers buy recovered posts:
   text, media thumbnail, posted date vs captured date, status pill
   (live/deleted/unknown), snapshot link, copy-citation button.
   Capture-table stays as "all captures" expert view.
3. **Timeline header.** Posts/captures per year bar chart + date-range
   summary above results (competitor standard, cheap to render).
4. **Sample report.** One fully unlocked example (public-figure/org
   handle, dated, refreshed monthly) linked from hero + zero-results.
   Replaces removed demo search without dead-ending first run.
5. **Zero/partial states as guidance.** Spelling, widen dates
   (all-time Starter+), try All networks, try post-URL mode, sample
   report. Partial: which networks didn't answer + one-tap retry of
   only those.
6. **Shareable state.** Search params in URL (handle/network/dates/
   tab/facets), copy-link; refresh/back restore. No handle logging
   server-side — URL is user's choice.
7. **Mobile results.** Cards + sticky summary/upgrade bar, facet
   sheet, thumb-zone primary action; verify at 360px (untested).
8. **Pricing clarity.** Per-account pass vs subscription vs pack
   comparison in plain words; renewal/cancel terms inline; "what
   free already showed you" recap at paywall (real counts only).
9. **Dashboard value.** Saved searches/reports, usage meters vs caps,
   renewal date, pack library with re-download, credits ledger view.
10. **Trust surfaces.** Methodology/provenance page, pack verifier,
    status page for index health (per-network answering rate),
    changelog. Provenance is a feature in this category.

## Feature gaps for customers (by segment)

- **Dating/verify (HandleHistory):** one-tap report link/PDF to share
  with a friend, timeline view, "first seen / last seen" per network.
- **Journalist/OSINT (PostTrace):** saved searches, re-run + diff
  since last run (new/deleted since), batch CSV in/out, keyword
  alerts are monitoring — avoid; manual re-run diff is safe.
- **Legal (PastProof):** PDF evidence report, signed manifest, free
  verifier, chain-of-custody/methodology page, per-report purchase.
- **Brand/hiring:** batch progress + partial export, dedup/collapse
  controls, scheduled re-check is monitoring — avoid unless ethics
  review; FCRA guardrails stay.
- **All:** media thumbnails, text search within results, export
  Markdown/PDF, account recovery/support contact that answers,
  status/health transparency.

## Prioritized list

Effort S=hours, M=day-ish, L=multi-day. Impact = customer/conversion.

### P0 — before marketing spend
1. **Broad search reliability + speed budget.** Target: @jack-class
   broad ≥10/14 answered, captures >0, p50 <2 min, with per-network
   checklist UI. Server cache/retry done; tune concurrency/deadline
   against live benchmark, publish internal benchmark table.
   Effort M. Verify: 5 timed live runs, median reported.
2. **Close money path live.** Key pastes (Clerk webhook, Stripe,
   Resend, R2), prod sign-up proof, live $0.50 Sample + refund,
   receipt emails. Effort S (John gates) + S verify.
3. **Sample report + first-proof free layer.** Fully unlocked dated
   sample; free shows count/timeline/first deleted post where found.
   Effort M. Verify: sample renders signed-out, no locked data leak.
4. **Result cards with text/media/status + timeline header.**
   Effort M–L. Verify: X/IG broad results readable without opening
   snapshots; unknown never labelled deleted.
5. **Partial-retry + zero-result guidance.** Retry only didn't-answer
   networks; zero state offers widen/sample/post-URL. Effort S–M.

### P1 — conversion/retention
6. Per-account / per-report pass pricing test ($4.99-class) alongside
   subs/packs; paywall recap of real free counts. Effort M (Stripe).
7. PDF + Markdown export; evidence pack signed manifest + free
   verifier page + methodology page. Effort M.
8. Saved searches + re-run diff (new/deleted since last run),
   dashboard usage meters, pack library. Effort M–L.
9. Shareable URL state + copy citation per result. Effort S–M.
10. Collapse/dedup control + cursor paging beyond tier limit teaser.
    Effort M.
11. Mobile 360px pass + facet sheet + sticky summary. Effort M.
12. Index health/status page (answering rate per network, no source
    names). Effort S–M.

### P2 — later / evaluate
13. Reddit deleted-coverage source evaluation (free, ToS, ethics).
14. Presence-check (Sherlock-style) as separate labelled feature —
    only with false-positive design + ethics review.
15. Done-for-you evidence collection service (Page Vault model).
16. Reverse image / name-email-phone inputs — **reject** (scope/ethics).
17. Monitoring/alerts — **reject** under current ethics; manual
    re-run diff instead.

## Marketing-ready eval (gate checklist)

Ready when all true: broad benchmark P0-1 passes live; sign-up +
$0.50 live purchase/refund proven; receipt email arrives; sample
report live; pricing/renewal copy exact; SEO og/sitemap/Search
Console done; support email monitored; status/trust pages live.
Then: AlternativeTo/SaaSHub → Product Hunt/Indie Hackers →
r/indiehackers → OSINT listings (drafts ready in
`docs/marketing-drafts-ready.md`). Show HN hand-written by John.

## Sources (read 2026-12-14)

- https://deletedtweetsfinder.com/
- https://deletedtweets.tools/
- https://seedeletedposts.com/
- https://github.com/claromes/waybacktweets/releases
- https://claromes.com/blog/major-release-v1-0-of-wayback-tweets
- https://getproofsnap.com/compare/best-web-evidence-tools-2026.html
- https://getproofsnap.com/vs/hunchly-vs-proofsnap.html
- https://revealer.us/blog/social-catfish-alternatives
- https://revealer.us/blog/best-free-osint-tools
- https://www.algolia.com/doc/guides/building-search-ui/what-is-instantsearch/js.md
- https://artechio.com/blog/loading-state-ux-skeleton-spinner-progress/
- Local: docs/competitor-free-search.md, docs/layout-plan-v2.md,
  docs/coverage-audit-2026-12-12.md, docs/connections-audit.md
