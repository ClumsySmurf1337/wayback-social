# Admin ops runbook (#122)

Surface: `POST /api/admin` with header `x-admin-secret: <ADMIN_SECRET>`
(Pages secret, never in repo/chat). No UI by design — the secret
header is the gate; every mutating action writes `admin_audit_log`.

## Actions

| action | body | notes |
|---|---|---|
| `status` | `{email}` | user + licences + passes |
| `billing_lookup` | `{email}` | subscriptions (Stripe ids), licences, passes, credit balance — refund/support lookup |
| `credit_adjust` | `{email, delta, idempotency_key, reason}` | one ledger row; retry with same key is a no-op; delta ±100000 max |
| `pass_revoke` | `{email\|clerk_user_id, kind?, reason}` | revokes active passes; revoked intro passes still count as used |
| `suspend_user` | `{email\|clerk_user_id, reason}` | D1 suspension + Clerk ban + **Stripe billing paused** (`pause_collection[behavior]=void`) |
| `unsuspend_user` | `{email\|clerk_user_id, reason}` | lifts suspension + Clerk unban + Stripe billing resumed |
| `suspend_licence` / `unsuspend_licence` | `{key_prefix\|email, reason}` | never send a full key |
| `grant_studio` | `{email\|clerk_user_id, reason}` | free Studio admin grant |

## Suspension billing policy

A suspended subscriber is **not billed**: `suspend_user` pauses
every live Stripe subscription for the account (invoices voided
while paused). The response reports `billing_paused` honestly —
`false` + note means pause it manually in the Stripe dashboard
(subscription → Pause payments) before closing the ticket; this
happens when `STRIPE_SECRET_KEY` is unconfigured/invalid or Stripe
errors. `unsuspend_user` resumes billing; check
`billing_resumed` the same way.

## Launch-pricing end (#120)

End condition (pricing.yaml `launch`): 90 days after
`launch.started_on` (John sets it on launch day) or 500 buyers,
whichever first. Check buyers any time:
`{"action":"launch_status"}`. When either limit is hit: create
regular-price Stripe Payment Links, swap them into
`web/config.js` CHECKOUT links, set the launch note aside in
pricing.yaml + `python scripts/sync_pricing.py`, redeploy, and
verify the pricing page shows regular prices before announcing.

## Refunds

Find the purchase with `billing_lookup` (Stripe subscription /
customer id), refund in the Stripe dashboard, then confirm the
webhook reversed entitlement (`billing_lookup` again: subscription
canceled / licence revoked / pass revoked / credits debited).
Partial refunds revoke fully today (tracked separately, #92) —
note that to the customer before issuing one.

## Example

```sh
curl -s https://deletedproof.northforgelabs.dev/api/admin \
  -H "x-admin-secret: $ADMIN_SECRET" -H 'content-type: application/json' \
  -d '{"action":"billing_lookup","email":"buyer@example.com"}'
```
