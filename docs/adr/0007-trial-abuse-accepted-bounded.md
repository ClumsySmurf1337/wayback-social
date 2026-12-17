# ADR 0007 — Trial abuse: accepted, bounded (#126)

Status: proposed default, awaiting John's confirm-or-change
(prepared 2026-12-15; not a John decision until he says so).

## Context

The free trial is once per account (Clerk id + email, enforced in
`functions/_lib/passes.js` with partial unique indexes). A person
with many emails can repeat it; there is no card by design.
Terms previously said "one account per person" with no
enforcement behind it.

## Decision (default)

Accept the abuse surface, bounded:

- Trial = Starter caps for 7 days, 0 evidence reports, no cloud
  quota beyond free, rate-limited like any account — the cost of
  a repeat trial is bounded compute, not paid inventory.
- No card, no phone, no device fingerprinting added: friction
  would cost more real signups than repeat trials cost.
- Terms now match enforcement: one trial per account; extra
  accounts created to repeat trials/passes or bypass limits may
  be suspended (admin `suspend_user`, billing paused — #122).
- Revisit if trial starts/day or proxy cost crosses a threshold
  John sets; the next lever is email-verification strictness in
  Clerk, then a card-required trial.

## Consequences

Repeat-trial users get Starter search, nothing sellable. Support
can revoke passes (`pass_revoke`) and suspend repeat offenders
without a code change.
