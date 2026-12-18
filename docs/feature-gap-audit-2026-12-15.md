> Docs hygiene status (2026-12-15): gap log → GitHub. Filed #108 (Stripe key); 21 payloads ready in `issues-ready-2026-12-15.md`, not yet filed. This doc is evidence/status only, not a second backlog.

# ArchiveCheck missing-features gap audit — 2026-12-15

Read-only audit (builder owns code; no code changed by this pass).
Snapshot: local tree 2026-12-16 ~02:02 UTC (builder edits landed
00:49–00:52 UTC same night — re-check file:line before fixing).
Local tree is not a git checkout; live state taken from
`docs/prod-gates-marketing-readiness-2026-12-15.md` (main d9b6224),
not re-fetched here. Method per FOUNDATION: every claim in
pricing.yaml / pricing.html+pricing-ui.js / terms / privacy / trust /
index / research / guides traced to UI caller → API → entitlement →
test. Local ≠ live; a server endpoint with no web caller is
"missing" for web buyers (CLI is internal only). Node suite this
pass: 294 pass / 0 fail. `docs/issue-tracker.md` is stale
(2026-11-27) and was not used as current truth.

## Severity counts (feature gaps found this pass)

- **sev4 = 0**
- **sev3 = 3** — paid/advertised features with no web path:
  replay-text+credits, cloud-saved packs upload, Studio-sub seats.
- **sev2 = 17** — claim-risk / partial / bypassable (listed §3).
- **sev1 = 5** — minor undisclosed caps and stale surfaces (§4).
- Carried prod gates (not double-counted above, from prod-gates
  doc): sev3 money path (stored Stripe key 401 + $0.50 card proof),
  browser auth/search proof, UI acceptance/freeze; sev2 Clerk
  webhook delivery, broad re-benchmark, SEO consoles.
  **Marketing sign-off blocked while any sev3 stands.**

## 1. Feature matrix (claim → reality)

| Feature | Claim (source) | Reality in code | Verdict |
|---|---|---|---|
| Handle search, single network | All sources merged, dated, deduped (index) | Wayback+Arquivo+Ghostarchive+CommonCrawl patterns all 14 nets + live (7 nets) in `web/console.js search()`; dedup alias-aware; didn't-answer ≠ 0 | OK (live proof owed) |
| All-networks broad | All 14 checked every tier, Free shows 2 / Starter 7 / Pro all; captures/search cap | Server session slots+row budget (`_lib/broad-gate.js`); fallback sources run **only if count < limit** (`web/modes.js checkNetwork`); limit is **per network**, only 3 samples/network rendered | Partial — §3.3 |
| Keyword (Pro) | "Full-text search across the index", no handle needed (index/pricing) | One full-text source only (Arquivo textsearch via `/api/arquivo?mode=keyword`), server-gated Pro; results not restricted to 14 networks; date filter applied **after** maxItems | Partial — §3.4 |
| Single post URL | Any network, detected from link | Wayback+Arquivo+Ghost+CC+MemGator exact-URL; honest bad-URL error | OK |
| Date range | Free last 2 years, all-time Starter+ (index) | `clampFromDate` in all proxies; silent clamp; live rows ignore range; batch has no dates | Partial — §3.5 |
| Snapshot viewer | Own viewer, check actual content, no upstream named | `/api/snapshot` s=1..5, sandboxed, rewrites upstream links; CC (s=4) serves index JSON, not capture content; Ghost fallback = search page | Partial — §3.14 |
| Deleted highlight | Deleted posts highlighted / Deleted tab | Main search never live-checks; verdict only from diff/citations, so tab/highlight empty on homepage results | Partial — §3.6 |
| Batch | "Same archive search across many handles", 1/10/50/200 (research/pricing) | Targets cap enforced; **Wayback patterns only** (`web/batch.js checkTarget`), no other sources, no date range | Partial — §3.2 |
| Deleted diff | Starter+, live/deleted/unknown, snapshot kept | Gate client+server (`/api/live-check`); **Wayback only** (`web/diff.js`), silent 100-post cap | Partial — §3.2 |
| Citations | Citable list, verdicts, retrieval date | md/csv/copy; live check optional; not tier-gated in UI (server live-check is Starter+ — free click gets gate error path) | Mostly OK |
| Exports | Free CSV; Starter +JSON; Pro/Studio +JSONL+HTML (chart/guides) | Buttons everywhere are CSV/JSON only; JSONL+HTML exist only inside Studio evidence pack — Pro cannot get them | Missing — §3.1 |
| Evidence pack | Studio 10 total / sub 10/mo; pass 1; SHA-256 manifest, triage | Browser ZIP + manifest OK; no post text; allowance counting bypassable (below) | Partial — §3.7 |
| Cloud-saved packs | Subscriptions add cloud-saved packs (pricing); privacy retention 30d/12mo | Upload API exists (account+key auth, quota, R2) but **no web caller**; dashboard lists/downloads packs nothing on web can create | **Missing — §2.2** |
| Replay text / fetch cap | 2/100/1,000/10,000 fetches per search, all tiers ✓ (chart) | **No web replay-text fetch at all**; evidence pack states "Post text is not fetched in the browser" | **Missing — §2.1** |
| Credits top-up $15/500 | Never expire, balance on dashboard, 1 credit = 1 text past cap (pricing/terms) | Buy+balance+ledger+refund-reversal OK; **no web spend caller** (`/api/credits/spend` only CLI `credits_client.py`); monthly sub credits grant into same unspendable balance | **Missing — §2.1** |
| Seats 5 | Studio/Bundle 5 seats; terms "up to 5 accounts" | Enforced only when 5 accounts link the **same licence key** (`link-licence`, seats.test 6/6); no invite UI; **Studio subscription has no seat mechanism**; dashboard says "share this plan" with no way to add anyone | **Missing (sub) — §2.3** |
| Trial/passes | Trial 7d Starter once, Sample $0.50/24h+1 report, Taster $1/7d+1, Week Pro $5/7d+1 repeatable, lapse, no renew | `passes.js`+`/api/trial`+webhook match copy; once-per-account by Clerk id+email; new email = new trial | OK, abuse §3.17 |
| Subscriptions | $9/$19/$49, annual 10×, cancel anytime, keep to period end, 7d grace, drop to pack/Free | Webhook lifecycle, grace, portal, dashboard state all present; annual credits granted 12× up front (undisclosed, generous) | OK (live proof owed) |
| Refunds | Email us, refunded plan/pass/credits reversed (terms) | Full refund/dispute revokes licence+pass+credits; **partial refund also revokes everything** (no amount check) | Partial — §3.8 |
| Admin | (internal) | `/api/admin` secret-gated: suspend/unsuspend user+licence, status, brands, resend check, proof session, grant Studio. No UI; no credit/pass/refund actions | Partial — §3.12 |
| Suspension | "We may suspend accounts" (terms) | Enforced in tier resolution, packs, credits, evidence, link, licence-check; Clerk ban best-effort; does not cancel Stripe sub; suspended = free search, snapshot still open | Mostly OK — §3.12 |
| Rate limits | (undisclosed) | Per-IP+licence hourly, tiered, hashed IP; fail-open without D1; broad fan-out burns anon budget in ~1–2 searches | Partial — §3.13 |
| SEO/guides | Guides, sitemap, og, JSON-LD, 5 brands | Present; sitemap lastmod stale; guides repeat replay-text/JSONL claims; consoles unverified (carried) | Partial — §3.16 |
| Brands ×5 | ArchiveCheck/DeletedProof/HandleHistory/PostTrace/PastProof, own canonical/og | Middleware SSR brand injection + D1 registry override + static fallback; same app/features all hosts | OK |
| Support/commercial | Priority human inbox 48h (Studio), Community (others), commercial licence | One sales inbox for all; no community exists; no commercial licence text anywhere | Claim-risk — §3.11 |
| Launch pricing | Ends after 90 days or 500 buyers, then regular | Copy only; no counter, no start date, no switch mechanism; regular-price checkout links don't exist | Claim-risk — §3.10 |

## 2. sev3 — advertised, no web path (fix or pull copy before marketing)

### 2.1 Replay-text cap + credits are unspendable on web
Chart sells fetch caps per tier and a $15 top-up; terms define
1 credit = 1 recovered text, no text no charge. No web code fetches
post text or calls `/api/credits/spend` (grep: only CLI + tests).
Subscription monthly credits (`grantSubscriptionCredits`, cap×months)
accumulate into the same dead balance — balance grows, never usable.
Exact fix, pick one: (a) build web replay-text (fetch snapshot text
via `/api/snapshot`-style proxy, extract post text, spend included
cap then credits, no-text-no-charge, tests per tier incl. pass/admin);
or (b) pull top-up card, fetch-cap chart row, "monthly credits",
terms credit clause until (a) ships. Selling (b)-state credits is
the single biggest claim risk in the product.

### 2.2 Cloud-saved packs cannot be created from the web
`/api/packs-upload` (POST declare + PUT bytes, account or DP2 auth,
monthly quota free 5/Starter 20/Pro 50/Studio 100, 10MB) has zero
web callers; `evidence-pack.js` only downloads locally;
`packs-ui.js` lists/downloads. A subscriber paying for
"cloud-saved packs" reaches an empty dashboard list forever.
Fix: "Save to cloud" action on pack build (hash blob, POST+PUT with
session token, quota/retention shown, error states), or pull the
claim from pricing-ui sub cards + pricing.html + privacy retention.
Also disclose quota + 10MB cap wherever the feature is sold.

### 2.3 Studio subscription seats don't exist; licence seats need key-sharing
Pricing chart + terms promise 5 seats/accounts for Studio (sub and
one-time read identically). Sub buyers get no invite, no seat table,
nothing. One-time/Bundle seats work only by giving 4 other people
the licence key to link — contradicts account-first "no keys to
paste" copy and is a credential-sharing instruction. Fix: seat
invite model (owner invites email → claim on sign-in → seat count
server-side for sub+licence, revoke frees seat, dashboard manage UI),
or qualify copy to "5 accounts can link one licence key; subscription
seats coming" — and remove dashboard "share this plan" until then.

## 3. sev2 — partial / claim-risk / bypassable

1. **JSONL+HTML exports (Pro+)** absent as exports; only inside
   Studio pack. Add download buttons gated by `caps.exports`, or
   change chart/guides to CSV+JSON (+pack formats for Studio).
2. **Batch + diff are single-source** (Wayback patterns only) while
   research copy says "same archive search" and the product model is
   all-sources. Evidence packs built from batch/diff silently omit
   other archives. Route both through the console source steps, or
   label them honestly in UI+copy.
3. **Broad "all sources × 14" is conditional**: fallbacks skipped
   once primary fills the per-network limit; "captures per search"
   cap is per network in broad (row budget = cap × shown networks);
   3 samples/network shown. Align copy ("up to N per network,
   newest 3 shown, download for all" — but broad export is only
   those samples, so say that) or run all sources unconditionally.
4. **Keyword** is one source, any-URL (not 14-network), handle
   filter is URL substring, date range filters after maxItems so
   in-range matches beyond the first page read as 0. Fix upstream
   date params/pagination, or qualify copy + widen fetch then filter.
5. **Date range leaks**: live rows ignore from/to (a 2020 range can
   show today's live posts, single + broad); free clamp is silent
   and `to` before the 2-year floor yields confusing empty. Filter
   live rows by range; surface clamped range in status line.
6. **Deleted highlight/tab** on homepage never populates (no live
   check in main search); paid users see Deleted (0) until diff.
   Live-check top-N unique posts for Starter+ in main search, or
   label tab "run deleted diff to check".
7. **Evidence allowance bypass**: one-time Studio counted in
   localStorage (`evidence-usage.js`) — clear storage/new device
   resets the "10 total"; account-first Studio without key also
   local-only despite server allowance existing
   (`evidence-account.js`); Studio sub **with** a stored key uses
   local count, stacking both allowances. Route all pack builds
   through POST `/api/evidence-usage` when signed in/key present.
8. **Partial refund revokes everything** (`charge.refunded`, no
   `amount_refunded` check; top-up reversal always debits 500).
   Policy + guard: revoke only on full refund; pro-rate credit
   reversal; test partial cases. (Carried from prod-gates.)
9. **pricing.yaml is not the single source** its header claims:
   trial/passes, cloud packs, monthly credits, date-range gate,
   seats model, support — none in yaml; header still says "No trial
   at launch"; sub-card features hand-written in pricing-ui.js and
   already drift (no seats/commercial/text-cap on Studio sub card,
   "Citations" Pro-only). Move pass/cloud/credit/seat definitions
   into yaml + sync, or downgrade header claim and add drift test.
10. **Launch-pricing end condition unenforced**: no buyer counter,
    no launch date, no regular-price links; "90 days or 500 buyers"
    will silently become false. Add counter+date+switch runbook, or
    soften to "launch pricing, regular prices shown".
11. **Support/commercial claims undefined**: "Priority (human
    inbox, 48h)" vs same inbox, no SLA tracking; "Community"
    support with no community; "Commercial use licence" with no
    licence text (terms don't grant/define it). Publish terms
    clause + support reality, or soften chart.
12. **Admin ops gaps**: API-only (secret in header, no UI/runbook
    in repo), no actions for credit adjust, pass revoke, refund
    lookup, user search beyond exact email; suspension doesn't
    cancel/pause Stripe subscription (suspended subscriber keeps
    being billed). Add runbook + billing action on suspend.
13. **Rate limits vs broad fan-out**: anon 300 proxy-hits/hr;
    one broad search ≈150–250 hits → second search 429s mid-run
    (partial networks, confusing); shared-IP (NAT/campus) users
    share budget; fail-open if D1 down. Budget per search-session
    instead of per proxy hit, or raise anon/free and state limit.
14. **Snapshot/evidence content claims**: CC snapshot = index JSON
    text, not the post; Ghost no-id fallback = search page; trust
    page "snapshot URL, timestamp, and digest" — manifest digests
    pack files, not snapshot content. Label CC rows "index record",
    fix trust wording.
15. **Cloud pack lifecycle**: no delete UI/API despite privacy
    "deleted sooner on request" (manual, unstated); retention relies
    on R2 lifecycle config not in repo; expired packs still listed.
    Add delete endpoint+button; verify lifecycle rules live.
16. **SEO/guides claim drift**: changelog/guide pages repeat
    replay-text + JSONL/HTML + old caps; sitemap lastmod
    2026-12-11; analytics off while guide claims weekly SEO report.
    Sweep guides with §2 fixes; bump lastmod on deploy. (Consoles:
    carried sev2.)
17. **Trial/pass abuse**: once-per-account = once per email;
    unlimited trials via new emails (no card, by design). Accept
    explicitly (cost = Starter caps + rate limits) or add friction;
    terms "one account per person" is unenforced — keep only if
    suspension actually gets used for it.

## 4. sev1

1. Dashboard history/usage are device-local; "usage this month"
   and recent searches don't follow the account (plan does). Label
   "on this device" everywhere (partly done) or sync server-side.
2. Account deletion/data export = email + manual review; no
   self-serve. Acceptable if honoured; state response time.
3. Dead checkout surface: Paddle/Gumroad placeholders reachable via
   `?checkout=` override; demo licence secret ships in config.js
   (documented, DP1 unlocks nothing in prod). Remove override in prod.
4. Stale docs: issue-tracker (Nov 27), pricing.yaml header,
   superseded audits not marked in-file. Mark or archive.
5. Undisclosed minor caps: diff 100 posts/run, batch 5 rows/target
   preview, broad 3 samples/network, pack upload 10MB/quota (§2.2).
   State in UI where hit.

## 5. What is genuinely built (don't rebuild)

Search orchestration (single/broad/URL, dedup, didn't-answer
states, pause/stop/resume), server tier resolution max(key, sub,
pass, admin), broad locked-row gate, keyword server gate, date
clamp, snapshot viewer + source-hiding, evidence ZIP+manifest,
pass/subscription/credit ledgers with idempotent webhooks,
refund/dispute revocation (full), billing portal, suspension
enforcement breadth, rate limiting, brand SSR ×5, guides/sitemap/
og/JSON-LD, honest-limits/FCRA copy. Test suites cover most
server paths (294 node tests green this pass); gaps above are
mostly **missing web callers and copy ahead of code**, not broken
server logic.

## 6. Prioritized exact fixes

**P0 — before any marketing post (with carried money/browser/UI gates):**
1. §2.1 choose build-or-pull for replay-text+credits+top-up.
2. §2.2 cloud-pack save-to-cloud caller, or pull claim.
3. §2.3 seat invites, or qualify seats copy (sub vs licence).
4. §3.8 partial-refund guard (one batched push with 1–3 copy/code).

**P1 — before paid push / Product Hunt:**
5. §3.1 JSONL/HTML export buttons. 6. §3.2 batch/diff all-sources.
7. §3.7 server evidence counting for all paths.
8. §3.3/3.4/3.5/3.6 copy-or-code alignment (broad, keyword, dates, deleted tab).
9. §3.9/3.10/3.11 pricing SSOT, launch switch, support/commercial terms.
10. Broad re-benchmark + Clerk webhook proof (carried).

**P2 — hardening:** §3.12 admin runbook+billing-on-suspend,
§3.13 session-based rate budget, §3.14/3.15 snapshot labels +
pack delete, §3.16 guides sweep, §4 sev1 list.

Left-off: audit only, no code touched. Builder/integrator owns
fixes; re-verify each sev3 with a web-caller grep + browser proof
per tier (free/starter/pro/studio-sub/studio-pack/pass/admin)
before calling it closed — endpoint existence ≠ feature shipped.
