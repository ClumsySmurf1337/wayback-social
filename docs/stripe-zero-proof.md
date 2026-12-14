# Stripe $0 live proof + credits/coupons (2026-12-14)

## Answer
Yes: 100% coupon pre-applied to a server-created Checkout Session
(mode=payment, Sample price) makes total $0, Stripe collects no
card, fires checkout.session.completed
(payment_status=no_payment_required, no PaymentIntent). Our
webhook grants Sample pass; Stripe receipt email may send, no
licence email for passes. This proves live webhook+entitlement,
not card charging/refund.

## Why not others
- Payment Link + promotion code: code is customer-facing; if
  leaked anyone gets free pass (once/account limits damage).
  Subscription 100%-once still collects card for renewal unless
  discount pre-applied + payment_method_collection=if_required
  and forever. Admin session coupon is never shown as a code.
- Customer invoice balance: applies to next finalized invoice
  (subscriptions/one-off invoices), NOT one-time Checkout, and
  not Checkout invoice_creation invoices. Could $0 a subscription
  invoice, bypasses Checkout proof.
- Billing credits: metered prices only, not our fixed plans.
- Cash balance: bank-transfer funds only, invoice credit doesn't fund it.

## Implemented
Admin action stripe_proof_session {email, clerk_user_id?,
price_id, product_id?} (x-admin-secret): single-use 100% coupon
1h/max1/product-restricted + session metadata kind=sample.
Webhook now grants only paid|no_payment_required (delayed unpaid
ignored). Sample once/account still applies: use test account.
Trigger after deploy with live Sample price/product IDs, open
returned URL, confirm $0, verify pass in dashboard/D1 + webhook.

## Clerk username
Email-only is supported: Dashboard > User & Authentication >
Email, Phone, Username > Username off (both prod+dev), keep Email
required + password/code. No Backend API field for identifiers
(instance PATCH covers test_mode etc only); dashboard or Clerk CLI
config patch. Existing users keep email sign-in; usernames stop
being asked/used as identifier. Do before more sign-ups.
