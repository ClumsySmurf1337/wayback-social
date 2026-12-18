# Track A backend bug hunt — 2026-12-17

Scope: `functions/` + `wayback_social/` production code and their tests only.
No `web/`, CI, push, merge, or deploy. **Local evidence only — nothing here
is production verification.** Working tree is not a git repo from this mount,
so develop head `11b3a72` could not be independently verified.

## Test counts (before → after)

| Suite | Before | After |
|---|---|---|
| Node `node --test functions/middleware.test.mjs functions/_lib/*.test.mjs functions/api/*.test.mjs` | 284 pass / 0 fail | **295 pass / 0 fail** (+11 new Track A tests) |
| Middleware script checks | 2007/2007 | 2007/2007 |
| Snapshot script test | pass | pass |
| Pytest `tests/ --ignore=tests/e2e` | 300 pass / 1 fail (stale SEO host expectation) | **306 pass / 2 fail** (+7 new Track A tests, SEO expectation fixed) |

The 2 remaining pytest failures are Track B asset-version drift, not
backend: `web/index.html` now references `v5.css?v=20261217c` while
`tests/test_csp.py` (`ASSET_VERSION = "20261217b"`) and
`tests/test_v5_ui_20261215.py` still expect `20261217b`. Integrator/Track B
to sync; Track A did not edit `web/` or chase the version string.

Reproduction first: new tests were run against unfixed code and failed as
designed (Python 6 fail / 1 pass; JS every group failed, and the
`reportsAllowance` invalid-anchor case hung the runner — the infinite loop
itself). Two pre-existing tests encoded the insecure `client_reference_id`
trust and were updated to the new contract (see sev2 #2).

## Bugs fixed

### Sev2
1. **Suspension email case bypass** — suspend/check/unsuspend matched email
   case-sensitively while admin input is lowercased; a mixed-case stored
   email could evade suspension. All email matches now `lower(email)`;
   tombstone is also created when a Clerk id is supplied but no row exists.
2. **Stripe `client_reference_id` account attachment** — it rides on the
   Payment Link URL, so anyone could attach a purchase/pass/subscription
   (or burn a once-per-account pass) to a victim Clerk account. Only
   server-set metadata `clerk_user_id` links now; guest buyers claim by
   checkout email as before.
3. **Unverified Clerk email claiming** — session/webhook email selection
   ignored verification status; an unverified address added to an account
   could claim guest subscriptions/passes/credits. Explicitly unverified
   addresses are now rejected (missing verification object = older API
   shape, still accepted).
4. **Seat invite masking** — `seatMembership` checked only the earliest
   invite; a lapsed/suspended first owner hid a later live Studio invite.
   All invites are checked in order.
5. **14-digit date bounds excluded their own day** — Arquivo, Common Crawl,
   Ghostarchive, MemGator compared 8-digit capture days against 14-digit
   `from`/`to` lexicographically, returning honest-looking empty. Bounds
   now compare by day; impossible calendar dates (2026-02-30) rejected.
6. **Snapshot SSRF via redirect + 404-as-200** — `redirect:"follow"` let an
   allowlisted archive host bounce the fetch anywhere; upstream 404 was
   served 200 with `public, max-age=86400`. Redirects are manual with
   per-hop allowlist validation; 404 is 404/no-store; code-5 credentials/
   ports rejected; invalid Common Crawl crawl id rejected instead of
   silently swapping crawls.
7. **Live-check SSRF** — Starter+ callers could HEAD/GET private/loopback/
   link-local/metadata URLs, redirects followed blindly. New
   `functions/_lib/host-guard.js` blocks literal private/internal hosts;
   redirects are manual and re-validated per hop; blocked = `unknown`,
   never fetched. Mastodon instance host in live-posts gets the same guard.
8. **Credit debit race** — replay-text and credits-spend read balance then
   debited; concurrent spends could go negative. New atomic
   `debitCredits` (balance check inside the INSERT, idempotent on ref,
   duplicate vs insufficient distinguished) wired into both.
9. **Stripe partial refund revoked everything** — any `charge.refunded`
   revoked licence/pass and reversed top-up credits regardless of amount.
   Partial refunds (`amount_refunded < amount`) now leave the purchase
   standing.
10. **Canceled subscription resurrection** — stale out-of-order
    `customer.subscription.created/updated` after deletion reactivated the
    row. Canceled is terminal for that subscription id.
11. **Duplicate invoice reset Studio reports** — redelivered
    `invoice.payment_succeeded` reset the 10/month allowance again.
    Same-period redelivery no longer resets.
12. **`reportsAllowance` infinite loop** — invalid/NaN period anchor looped
    forever. Guarded; unknown anchor reports periodStart null.
13. **Python unknown≠empty** — `cdx.query_many` raised `EmptyResultError`
    when every pattern errored/timed out; header-only CDX counted as
    captures; `search_wayback` emitted the header row as a fake record;
    Bluesky/Mastodon feed fetch errors reported `complete=True` (missing
    posts could verdict deleted); `diff_records` dropped rows on exception
    instead of marking unknown. All fixed.
14. **CDX upstream 4xx passthrough** — upstream body/content-type were
    served under our origin (could name the source / carry HTML). Now JSON
    502, unknown not empty.
15. **Config secret leak guard** — `CLERK_PUBLISHABLE_KEY` was served
    verbatim and publicly cached; a secret pasted there would ship. Only
    `pk_live_`/`pk_test_` values are served now.

### Sev3 (fixed in same batch)
- Free-range clamp Feb 29 → Mar 1 rollover (now clamps to Feb 28);
  `clampLimit` accepted `1e3`/`0x10` (now strict digits).
- CORS origin with credentials/path reflected (now rejected);
  `licence_key` query param now forces `no-store`.
- Rate-limit IP bucket trusted spoofable `x-forwarded-for` (now only
  `cf-connecting-ip`); admin endpoint moved off the shared search bucket
  to its own `admin` scope.
- Empty-email rows matched empty-email lookups in subscription effective
  tier, credit balance, admin pass-revoke/billing (now bind null / guard).
- `grantPass` could create an unclaimable orphan pass (now throws).
- `launchStatus` returned buyers=0 if the subscriptions table was missing
  (now counts per table, flags `buyers_is_floor`).
- Search-session POST without DB minted a session that locked every row
  (now 503); GET tier check now rate-limited.
- Licence email fetch throw propagated despite "email never blocks a
  purchase" (now `sent:false`).
- Middleware legacy/Pages redirects preserved nonstandard port and
  credentials (now stripped).
- Billing portal return URL always went to DeletedProof (now the
  allowlisted brand host the buyer came from).
- Packs PUT read the whole body before size check (content-length
  precheck added; chunked bodies still need a streaming cap — sev3 left).
- Evidence idempotency claim race: losing the claim to another owner
  answered `duplicate:true` (now re-reads owner, 409).
- Python: `fetch_cap=0` enriched everything (now none);
  `detect_network` substring-matched the whole URL (`evil.example/x.com`
  was X; now hostname-based, `threads.com` added); CSV formula injection
  and `javascript:` HTML export links neutralized.
- Stale SEO weekly test expected DeletedProof as default base;
  ArchiveCheck is the main host (test updated, `scripts/` untouched).

## Remaining sev3/sev4 (not fixed — product decision or bigger change)
- Replay-text `run_id` is client-chosen: a fresh run id resets the
  included fetch-text cap. Proper fix needs server-issued run/session
  binding — product semantics, not a half-fix.
- Sandbox webhook secrets (Stripe/Paddle/Clerk) accepted alongside live
  ones can mint/sync real records; may be intentional proof flows —
  needs John's env/gate decision, not silent removal.
- Stripe metadata tier/kind trusted without amount/price verification;
  shared-account foreign events could mint if metadata resembles ours.
- Seat/link-licence quota count-then-insert races; pack delete refunds
  monthly quota (needs tombstone/schema); snapshot content rewriting can
  alter archived text that names an upstream (evidence integrity).
- Broad-session reset / omitted-session single-search bypass; Turnstile
  token replay within validity window; JWKS unknown-kid refetch
  amplification; DNS-rebinding public names resolving privately (not
  visible from Workers).
- Seat members get Studio caps but no evidence allowance; admin grant
  presentation vs Studio; `passState` future-start reported as expired.
- Trailing-dot hostnames resolve to apex brand; legacy-host redirects are
  GET/HEAD only (POST/API not redirected — 308 would preserve bodies).
- Several search sources return oldest-first slices (partial vs complete
  presentation); Ghostarchive 200 block page reads as empty; MemGator
  fabricates status/mimetype; live-posts first-page-then-filter can miss
  in-range posts.
- Python: identifier interpolation into CDX patterns unvalidated;
  oEmbed live text attributed to archived capture; CLI `--plan` honor
  system (by design locally).

## Files changed
Production JS: `functions/_middleware.js`, `functions/_lib/{tier,rate-limit,
suspension,seats,subscription,passes,credits,admin-ops,licence-email,
clerk-session}.js`, new `functions/_lib/host-guard.js`,
`functions/api/{arquivo,commoncrawl,ghostarchive,memgator,snapshot,
live-check,live-posts,config,cdx,search-session,admin,billing-portal,
packs-upload,clerk-webhook,stripe-webhook,replay-text,evidence-usage}.js`,
`functions/api/credits/spend.js`.
Production Python: `wayback_social/{cdx,archives,live,parse,networks,
export,diff}.py`.
Tests: new `functions/api/tracka-edge-20261217.test.mjs` (11 tests),
new `tests/test_tracka_edge_20261217.py` (7 tests),
`functions/api/passes.test.mjs` + `functions/api/stripe-webhook-subscriptions.test.mjs`
(client_reference_id contract), `tests/test_seo_weekly.py` (main-host
expectation). This evidence file.
