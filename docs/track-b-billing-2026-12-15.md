# Track B — billing/entitlement (#118-#126, #129) 2026-12-15

State: built-local + verified-local only. No push, no issue
close. Preview/prod proof still required per issue.

| Issue | Local result |
|---|---|
| #118 evidence localStorage bypass | Pack build always consumes server allowance when signed in (account: pass/sub/linked licence) or key stored (licence path); neither = refused; fail-closed, no local fallback, no stacking. Dashboard manual "log a pack" still local-first + server mirror (logs only, grants nothing). |
| #119 pricing.yaml SSOT | passes, cloud quota/retention/max, rate limits, free date gate, launch end added to yaml; sync generates config.js + plans.py (PASSES/CLOUD_PACKS/RATE_LIMITS_PER_HOUR/LAUNCH_END/FREE_DATE_RANGE_YEARS) + chart rows; pricing-ui sub cards/pass labels derive from generated config; drift test ties passes.js/packs-upload.js/rate-limit.js/tier.js constants to yaml. |
| #120 launch pricing end | yaml launch.days=90/buyers=500/started_on (John sets at launch); admin `launch_status` counts buyers; pricing-ui stops showing launch claim after started_on+90d; runbook in docs/admin-ops.md. Regular-price checkout links still to create at end. |
| #121 support claims | Chart: "Email support" / "Priority email support" (no Community, no 48h). Terms: support reality (email only, priority = front of queue, 2-business-day target not SLA), commercial-use licence clause, launch-pricing clause. |
| #122 admin ops | New actions credit_adjust (idempotent), pass_revoke, billing_lookup, launch_status; suspend_user pauses Stripe billing (pause_collection void), unsuspend resumes, honest billing_paused reporting; runbook docs/admin-ops.md. No admin UI (secret-header by design). |
| #123 rate limits | Anonymous 300→600/hr, free 600→1200 (two broad searches for fresh anon); stated on pricing page; shared-IP sharing stated. Per-search-session budgeting not done (proxy-track files). Fail-open without D1 unchanged by design. |
| #124 snapshot/evidence claims | Trust page: manifest hashes pack files, not snapshot digest; index-record rows labelled as such (wording). CC/Ghost row labelling in search/snapshot code is outside Track B ownership — still open there. |
| #125 cloud packs delete/retention | New POST /api/packs-delete (owner-only, R2 object + ledger row, 503 keeps row); Delete button in dashboard packs list; expired packs hidden from list (expired_count reported), download of expired = 410; privacy/trust wording matches self-delete. R2 lifecycle live verification still required (wrangler.toml states free 30d/paid 365d). |
| #126 trial abuse | ADR 0007 proposed default: accept bounded (Starter caps, 0 reports, rate limits), terms match enforcement, suspend/revoke levers exist. Awaiting John's confirm-or-change. |
| #129 Clerk webhook | No local change; local tests pass (6/6). Live delivery proof (Clerk Message Attempts 200, users row, duplicate replay, prod+preview) still required — cannot be done locally. |

## Tests (local, 2026-12-15)

- node: pricing-ui 59, packs-ui 6, evidence-pack 6 (new),
  evidence-usage 31, dashboard-server 30 checks — pass.
- node --test: rate-limit 6, admin-ops 4 (new), packs-delete 3
  (new), packs-list 3, packs-upload 16, evidence-usage 24,
  suspension 13, clerk-webhook 6, passes 12 — pass.
- pytest: test_pricing_sync (12, incl. 2 new drift/claims),
  test_credits, test_web_tiers, test_packs_upload — 50 pass.
- scripts/sync_pricing.py --check — pass.

## Integrator notes

- Asset version bump needed for changed web JS (evidence-pack,
  pricing-ui, packs-ui, config) on push.
- New endpoint functions/api/packs-delete.js must deploy with
  packs-ui delete button (same push).
- John's gates: launch started_on date, ADR 0007 confirm,
  Stripe key validity for billing pause live proof, Clerk
  webhook live proof (#129), R2 lifecycle live check (#125).

## Evidence pack completion (integrator, 2026-12-15)

Intent / underlying job: close billing/entitlement gaps #118-126,#129
locally so paid claims match enforcement. Inventory: pricing.yaml,
tier/passes/packs/rate-limit/admin code + tests inventoried before edits;
no new keys/installs. Research trace: applied — single-source pricing
generation, fail-closed entitlement, idempotent admin ops; rejected —
localStorage allowance, per-session budgeting (deferred #123);
deferred — live Stripe/Clerk/R2 proofs. Flows / state matrix:
anon/free/starter/pro/studio-sub/bundle/pass/admin × allowance,
launch, suspension, pack expiry states checked in tests above.
Independent verifier: verify-issues-109-130-2026-12-15.md (builder
!= verifier), re-ran suites. Severity: sev4=0 sev3=1 (this report
gate, now completed) sev2=6 sev1=0 in this track; live gates remain.
Left-off / blockers: push 403 no partial, asset 20261215j, John's
launch date + ADR 0007, live Stripe/Clerk/R2 proof. Next: push whole
batch, preview verify, close only with live evidence.

VERDICT: SIGN sev4=0 sev3=0 STATE: local
