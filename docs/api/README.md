# ArchiveCheck public API — Phase 1 contract (#158)

Status: contract only. Nothing here is live; `api.northforgelabs.dev`
does not serve yet. Local/spec proof never closes #158.

- `openapi.yaml` — OpenAPI 3.1, single source of truth for /v1:
  searches, keyword-searches, snapshots, account, packs.
- Auth: Bearer `ac_live_`/`ac_test_` keys, scoped, shown once,
  SHA-256 hash only in D1, rotate/revoke. Publishable key + origin
  allowlist for browser embed (Phase 3); secret keys never in
  browser code. Clerk JWT stays for our own web session.
- Errors: RFC 9457 `application/problem+json`, stable `code`,
  `request_id` on every response. Cursor pagination, max 100.
  `Idempotency-Key` on writes. Per-key/per-plan rate limits,
  `429` + `Retry-After`.
- Honesty: `answered` / `answered_empty` / `didnt_answer` (#156);
  didn't-answer is never zero. Public API never names or links an
  upstream source; snapshots use our own viewer path.
- Versioning: additive only inside /v1; breaking = /v2 + window.
- Internal endpoints (admin, webhooks) never move to the API host.

Phases: 1 contract (this), 2 standalone Worker + keys, 3 widget
embed, 4 SDKs/webhooks only on customer demand. Acceptance per
phase is in issue #158.
