# Text-fetch credits ledger (issue #32)

Status: BUILT 2026-11-27 (John's call 2026-11-27 18:00 EST: build it,
tied to the Clerk account). Local only — ships in the post-merge
batch. Live proof is §8; nothing here has run against production.

## §0 — What this is

The $15 top-up buys 500 text-fetch credits (`pricing.yaml`
`launch.topup_credits`; `TOPUP = {'price': 15, 'credits': 500}` in
`wayback_social/plans.py`). Credits never expire. They are the
meter for text-fetch usage **past** a pack's included cap — pack
caps and free-tier counts are unchanged.

## §1 — The meter (what is actually metered)

Verified in code before designing — do not invent a price for
anything unmetered:

- **The CLI is the only text-fetch consumer.** `wayback_social/parse.py::_enrich`
  fetches each record's archived body via oEmbed — one fetch per
  record, capped by `fetch_cap` = the tier's `fetch_text` cap
  (free 5, starter 100, pro 1,000, studio 10,000).
  `archive`/`diff` default `--fetch-text` on; `find`/`batch`
  default off.
- **The web has no text-fetch at all.** The console lists CDX
  metadata and links OUT to web.archive.org replay URLs; the
  `fetch_text` caps exist in `web/licence.js` `PLAN_CAPS` but
  nothing enforces or consumes them. `web/evidence-pack.js`
  says "Post text is not fetched in the browser". So the web
  has no spend point yet — a web "Fetch text" action (replay-text
  proxy endpoint + extraction) is a follow-on (§9), NOT built here.
- **One credit = one post text actually RECOVERED past the
  included cap.** A fetch that returns no text costs nothing:
  the buyer is charged for what they got, which is also what the
  CLI shows them ("text recovered for N"). The spend call's
  `fetched` field is the recovered count, not the attempt count.

## §2 — Design

### Metadata field (display only)

Clerk `public_metadata`:

- `credits_balance` — integer, the balance as last synced.
- `credits_updated_at` — ISO string of the last sync.

Readable client-side, which is what the dashboard display uses
first. It is a **mirror, never the authority**.

### Ledger (authority)

Migration `migrations/0008_credit_ledger.sql` (0006 is reserved
for the subscription build, 0007 for trial expiry):

```sql
credit_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clerk_user_id TEXT,            -- NULL until claimed (guest buy)
  email TEXT NOT NULL,
  delta INTEGER NOT NULL,        -- +500 top-up, -N spend, -N refund, +N grant
  kind TEXT NOT NULL,            -- topup | spend | refund | grant | adjustment
  ref TEXT,                      -- idempotency key, UNIQUE (partial index)
  stripe_session_id TEXT,
  stripe_payment_intent TEXT,
  note TEXT,
  created_at INTEGER NOT NULL   -- unix seconds
)
-- indexes: clerk_user_id, email, stripe_payment_intent
```

Append-only. Balance = `SUM(delta)` over the rows owned by the
account. A row is owned by `clerk_user_id` when known, else by
`email` with `clerk_user_id` NULL until claimed — the two
branches never overlap, so a balance query
(`WHERE clerk_user_id = ? OR (clerk_user_id IS NULL AND email = ?)`)
never double-counts.

### D1 wins, metadata repairs

Server-side spend checks read D1, never the metadata. If the
two drift, D1 wins and the next sync repairs the metadata:
`GET /api/credits/balance` recomputes from D1 and, when the
metadata value differs, `PATCH`es Clerk to the D1 value
(best-effort — logged, never fails the request).

### Clerk Backend API

Metadata writes go through `PATCH /v1/users/{id}/metadata`
(API version 2026-05-12+, deep-merge; keys set to null are
removed) with `CLERK_SECRET_KEY`, server-side only, from the
Function — the secret never reaches the browser. Legacy
fallback: `PATCH /v1/users/{id}` with `public_metadata`
(pre-2026-05-12 shape) on 404/400. See `functions/_lib/credits.js`
(`syncCreditsMetadata`, `readCreditsMetadata`).

## §3 — Flows

### Top-up purchase (webhook)

`checkout.session.completed` for the $15 top-up price
(`price_1UgR0MGW6yc5Tf5G9nfyhfkd`, metadata tier `topup`):

1. `functions/api/stripe-webhook.js` `creditTopup()` — finds the
   buyer by Clerk user id (when the checkout carried one) or by
   purchase email (claim path, same pattern as #33).
2. Inserts a `+500` `topup` row, idempotent on the Stripe
   session id — a duplicate delivery is a no-op.
3. Syncs the new balance into Clerk metadata (best-effort).
4. No licence key is minted, no licence email is sent — the
   buyer gets Stripe's receipt and sees the balance on the
   dashboard.
5. If the `credit_ledger` table does not exist yet (migration
   0008 not applied), the webhook answers 500 so Stripe retries
   — credits are never silently dropped.

### Spend (CLI)

After a `--fetch-text` run that went past the included cap:

1. The CLI computes `excess = max(0, recovered - included)`.
2. `POST /api/credits/spend {key, fetched: recovered,
   idempotency_key}` — one per run (`archive`/`diff`), one per
   network/target (`find`/`batch`, key `run-id-net.id`).
3. The server debits `min(excess, balance)` — never below zero;
   a shortfall is clamped and reported (`{shortfall}`), never
   refused (the run already happened).
4. A retried POST with the same idempotency key returns
   `duplicate: true` and never debits twice.
5. If the ledger cannot be reached, the CLI prints a warning
   and keeps the run's output — the spend is NOT debited and the
   run is never broken by the ledger.

### Claim (guest buy → sign-in)

A top-up bought signed-out is email-keyed (`clerk_user_id`
NULL). When the buyer signs in, `GET /api/credits/balance`
stamps those rows with the Clerk user id (and the webhook
stamps them at credit time if a `users` row already exists for
the email). The balance then follows the account, not the key.

### Refund

`charge.refunded` calls `reverseTopupByPaymentIntent()`: it
debits `min(500, current balance)` as a `refund` row — credits
already spent stay spent; the balance never goes below zero.
Idempotent on the refund event id.

### Subscription grants (seam for #33, NOT built here)

`kind = 'grant'` is reserved for the subscription build's
monthly text-fetch credits. The grant writer is not built in
this track — #33 decides the grant amounts and whether monthly
grants accumulate or refresh.

## §4 — CLI

`wayback_social/credits_client.py` — `get_balance(key)`,
`report_spend(key, recovered, included, run_id)`,
`resolve_fetch_cap(plan, key, want_credits)` (single-unit
commands), `credit_pool_for_run(key, want_credits)`
(multi-unit commands). Every function is best-effort and never
raises: a ledger that cannot be reached means "cap only, no
credits spent". API base: `WAYBACK_SOCIAL_API_BASE` env var,
default `https://deletedproof.northforgelabs.dev`.

`--fetch-credits` on all four fetch commands (`archive`,
`diff`, `find`, `batch`):

- `archive` / `diff`: the cap for the run is `included +
  balance` (read once); one spend report per run.
- `find` / `batch`: the balance is read once and shared as a
  pool across networks/targets — each unit's cap is `included +
  pool remaining`, the pool drops by what the unit spent, and
  each unit reports its own spend (the server still clamps
  every debit at the real balance, so local pool drift is
  harmless).
- Without `--licence KEY` the flag prints a note and fetches
  within the plain cap (credits live on the buyer's account).
- Without `--fetch-text` the flag prints a note and does
  nothing. A zero balance or an unreachable ledger likewise
  leaves the plain cap with a note — never a silent failure,
  never a broken run.

## §5 — Dashboard display

`web/credits-ui.js` — self-mounting, no auth-file changes:

- Prefers a `<div id="credits-balance"></div>` inside the Usage
  card; else appends a stat to `#usage`; else to
  `#account-card`. Must load AFTER `auth.js` (it reads the
  session token from `WS_AUTH`).
- Server balance first (GET `/api/credits/balance` with the
  session token, which also claims guest rows + repairs the
  metadata); Clerk metadata mirror as fallback, labelled
  "from your profile"; signed-out renders nothing.
- The top-up link comes from the active checkout provider
  (`web/config.js` — Stripe live link, placeholder → pricing).
- **Wiring open item:** `web/dashboard.html` does NOT load
  `credits-ui.js` yet — the layout-redesign agent is
  restructuring the dashboard right now. Snippet for that
  agent: add `<script src="credits-ui.js"></script>` after
  `auth.js`, and optionally `<div id="credits-balance"></div>`
  inside the Usage card. Until then the display ships dormant.

## §6 — Endpoints

- `GET /api/credits/balance` — `?key=` (CLI path: verify key
  → licences row → balance) or Bearer session token
  (dashboard path: claim + metadata repair). 401 no auth,
  503 no DB, 404 no D1 row.
- `POST /api/credits/spend` — `{key, fetched,
  idempotency_key}`. 503 fail-closed with no DB; 403 revoked
  licence; duplicate ref → `duplicate: true`.
- Dev-server routes in `scripts/dev-server.mjs` (both answer
  their honest 503s without D1, like `/api/evidence-usage`).

## §7 — Tests

- `functions/api/credits-balance.test.mjs` (6), `credits-spend.test.mjs`
  (5), `stripe-webhook.test.mjs` (9, incl. the top-up crediting
  test), `stripe-webhook-refunds.test.mjs` (5, incl. the refund
  reversal test) — 25 server tests, all in CI.
- `web/credits-ui.test.js` (10 checks) — in CI.
- `tests/test_credits.py` (23) — CLI client (balance/spend/cap
  resolution with monkeypatched `requests`), constant sync
  (`pricing.yaml` ↔ `plans.py` ↔ `functions/_lib/credits.js`),
  the `--fetch-credits` flag on all four commands, and two
  end-to-end CLI runs (archive extends the cap + reports the
  spend; batch spends per target with the pool decrementing).

## §8 — Live-proof checklist (after the post-merge batch ships)

1. Apply migration 0008 with `--remote` (John's approval tap —
   D1 writes are human-gated), alongside 0004/0005.
2. Register the Stripe webhook endpoint (test mode first) with
   `checkout.session.completed` + `charge.refunded` — see
   `docs/stripe-webhook.md` §6. `CLERK_SECRET_KEY` is already
   set in both envs.
3. Sandbox: buy the $15 top-up with test card 4242… → webhook
   → `GET /api/credits/balance?key=` shows 500; dashboard
   shows 500.
4. CLI: `wayback-social archive x <handle> --licence <key>
   --fetch-credits` past the included cap → spend reported,
   balance drops by the excess.
5. Sandbox: refund the top-up in the Stripe dashboard → balance
   drops by the unspent remainder, never below zero.
6. Then live, same steps, small amounts, reported in the main
   chat (the $0.50/$1/$5 live-check authorization covers
   cheap-sample purchases; a $15 live top-up is its own
   purchase — say so before running it).

## §9 — Follow-ons (not this issue)

- **Web "Fetch text" action:** the web console has no spend
  point yet. Needs a replay-text proxy endpoint + extraction
  (the web must never fetch archive bodies client-side for
  metering), then a per-search spend call like the CLI's.
- **Credits receipt email:** a top-up buyer currently gets only
  Stripe's receipt + the dashboard balance — no licence-style
  email is sent for top-ups. Worth adding (same Resend helper
  as the licence email) so the buyer has a receipt naming the
  500 credits.
- **Grant amounts / refresh vs accumulate:** #33's decision
  (subscription monthly credits).
