# Trial key + $0.50 live-check + cheap sample packs, and the prod user test

At prod we use **live Stripe** and run a **real end-to-end user test** (buy as a user: pay → webhook → licence → dashboard shows the plan). This issue defines the trial, the micro-purchases, and the live checks for all of them. Defaults below are proposals — John corrects any number he wants different.

## What the research changed (vs the first draft, 2026-11-27 ~16:21 EST)

- **$0.01 → $0.50.** Stripe's minimum charge is **$0.50 USD** (Stripe docs: "The minimum amount is $0.50 US or equivalent in charge currency"). A $0.01 Payment Link would fail at checkout — the $0.01 live-check is impossible on Stripe. The "Sample pass" is now **$0.50**, the cheapest live charge Stripe allows. It proves exactly what the $0.01 was meant to prove.
- **$1 Taster is now once per account.** The first draft put no limit on it. At $1 for a report + 7 days of Starter caps, repeat buying would undercut Studio (10 reports for $49: ten $1 Tasters = $10 for 10 reports). One per account, like the trial.
- **$5 Week Pro reports: 3 → 1.** Three reports for $5 ($1.67 each) would let a reports-only buyer get 12 reports for $20 via repeat rentals, undercutting Studio's 10 for $49. One report per rental keeps it at parity ($50 for 10 via rentals ≈ $49 Studio) while still letting the buyer see the flagship output once. The rental itself stays repeatable (a weekly pass, not an intro offer).
- **Trial length stays 7 days.** 7-day trials are the norm for simple single-user products with instant value (Customer.io: 7–14-day trials outperform 30-day trials by 71%; 7 days fits low-price B2C with fast time-to-value), and it matches ProofSnap's 7-day trial — the closest rival in this niche. One search is the whole value, so a week is plenty, and it keeps one consistent 7-day window across trial, Taster and Week Pro. The alternative is 14 days (the most common SaaS length — 62% of products per ChartMogul/ProductLed, Jan 2026); it is more forgiving for a once-ever key but weaker on urgency. John picks.
- **Trial has no evidence-pack reports — kept, with the reason now stated.** Nothing evidence-grade is free anywhere in this niche: ProofSnap charges $4.99 for 10 captures and its 7-day trial needs a card. Our free tier already shows counts and dates; the trial upgrades the search caps, and the $0.50/$1 purchases are how a user tastes a report.
- **Refund check added to the prod user test.** Stripe keeps the processing fee on a refund, so refunding the $0.50 charge costs at most $0.31 (or $0 if it processes as a reversal). The webhook already cancels licences on refund — the live check proves it.
- **Expiry enforcement is server-side only (build note).** A DP2 key carries no expiry in its signed payload, so a pasted key alone cannot prove it is still valid. Expiry must be enforced from D1 (`expires_at` checked on link and on every tier sync); the website must not treat a pasted time-limited key as live without that check.
- **Caps are per search across all sources combined.** One search runs across Wayback CDX + Arquivo.pt + Ghostarchive + Common Crawl + MemGator automatically; the cap (e.g. 250 captures) is the merged total, not per source.
- **Pricing-page placement follows the new layout.** Trial/sample entry points sit with the subscription pricing (monthly/annual), not just under the one-time packs.

## 1. Free trial key — what the trial user gets

- A DP2 trial key at **Starter-tier caps: 250 captures/search, 7 find-networks, 10 batch searches** (10× the free tier's 25/3/3, same caps as the $9 Starter pack).
- **Lasts 7 days** from the day it is minted.
- **Limits:** 1 trial per Clerk account/email, ever. **No evidence-pack reports** (trial is for searching; reports stay paid — see the research note above). No top-ups. When it expires the account drops back to the free tier (25 captures/search, 3 find, 3 batch).
- **How to get one:** signed in, **no card** — request from the pricing page, key emailed + shown once (same one-time-receipt rule as paid keys: the website never re-shows a key). No card, no auto-renew, no auto-charge: unlike ProofSnap's 7-day trial (card required, billing starts day 8) and Social Catfish's $5.73 3-day trial (auto-renews at $27.48/mo), ours simply lapses to free.
- **How it differs from the subscription plan:** `docs/pricing-features.md` §6 says "no trial at launch — the free tier IS the trial", meaning no card-required subscription trial that auto-converts. This trial key is different: a free, no-card, one-time 7-day Starter taste that lapses to free and never charges. It does not change §6.
- **Build:** licences need an expiry — add `expires_at` to the licences table (new migration 0007, or fold into 0006 with the subscription work); the tier check must respect expiry; trial keys flagged so one-per-account is enforced in D1. Expiry is enforced server-side (D1), not from the key alone — see the research note above.
- **Live check:** request a trial as a test account → key works → caps enforced → after 7 days (or a forced-expiry test) the account drops to free → a second request on the same account is refused.

## 2. $0.50 live-check purchase — what the buyer gets

- A live Stripe Payment Link for **$0.50 ("Sample pass")** — the lowest amount Stripe allows (see the research note above; $0.01 cannot be charged).
- **Unlocks: 24 hours of Starter caps (250/7/10) + 1 evidence-pack report.**
- **Limits:** once per account; 24h expiry. Its job is proving real checkout end to end, not revenue. Net kept after Stripe's fee (2.9% + 30¢): **$0.19**.
- **What it proves that test mode cannot:** test mode proves the webhook logic with test cards; live mode proves the live keys, the live webhook endpoint + signing secret, a real card authorization, and the full path in the exact prod config.
- **Live check:** buy with a real card in live mode → webhook mints/applies the licence → dashboard shows Starter for 24h → drops to free after. Then refund the $0.50 in the Stripe Dashboard → webhook `charge.refunded` revokes the licence → dashboard drops to free. Refund cost: at most **$0.31** (Stripe keeps the original processing fee; $0 if it processes as a reversal, which happens for refunds issued very shortly after the charge).

## 3. Cheap sample packs — what each gets

Real sellable products (low-friction entry), same live-check flow as the $0.50 pass:

- **$1 "Taster":** Starter caps for **7 days** + 1 evidence-pack report. **Once per account** (intro offer — see the research note above). Net kept after Stripe's fee: **$0.67**.
- **$5 "Week Pro":** Pro caps (2,500/14/50) for **7 days** + **1** evidence-pack report. **Repeatable** — a weekly rental, not an intro offer. Renting only makes sense for ≤3 weeks ($5/week vs $19 Pro forever), so rational buyers convert to the one-time pack. Net kept after Stripe's fee: **$4.56**.
- **Build:** new Stripe **live** products/prices + Payment Links, same recipe as the one-time packs (no tax_code, automatic_tax off — sales-tax decision #28 still flagged, not changed silently). Webhook treats them as time-limited packs (expiry, like the trial). Pricing page lists them with the subscription pricing (see the layout note above).

## 4. Prod user test (end to end, live Stripe)

Run as a real user with a test account, after the prod deploy:

1. Sign in → buy the $0.50 live → webhook → licence auto-links to the account → dashboard shows Starter.
2. Run a search, confirm the caps; buy a $1 sample → confirm 7-day Starter + report.
3. Refund the $0.50 charge in the Dashboard → confirm the licence is revoked and the dashboard drops to free (refund path live check).
4. Confirm expiry drops the account back to free; confirm the $1 Taster cannot be bought twice on the same account.
5. Request a trial key on a second test account → confirm Starter for 7 days, one-per-account enforced (second request refused).

**Report every live charge** (amount, what it bought, what it proved) in the main chat. Total real-money cost of the full test, from the test buyer's side: $6.50 paid ($0.50 + $1.00 + $5.00), $0.50 refunded = **$6.00 net**. (On the seller side, Stripe keeps $1.09 in fees across the three charges, including $0.31 on the refunded $0.50.)

## Authorization

John approved the $0.01 + cheap-sample **real-money** live checks (2026-11-27). Small amounts only, after the prod deploy + this plan. The $0.01 is replaced by $0.50 because Stripe cannot charge $0.01 — same authorization, same "small amounts only" spirit, cheapest amount Stripe allows. This supersedes the earlier no-real-money rule for these amounts only. No other real-money test purchases without a fresh say-so.

## Dependencies

Prod deploy (merge) + Stripe webhook go-live (#23) + dashboard licence linking (#33) + licence expiry (this issue). Trial/sample work starts after the merge, with the subscription build (#33).

## Acceptance

- Trial key requestable from the pricing page, works, enforces caps + 7-day expiry + one-per-account; no card, no auto-charge.
- $0.50, $1, $5 purchases live in Stripe, each with a working Payment Link, webhook mint, dashboard plan, and expiry; $1 Taster once per account; refund revokes the licence.
- All five live checks above green on prod, with every charge reported.

## Sources (trial numbers, 2026-11-27)

- Stripe minimum charge $0.50 USD: Stripe docs, "Supported currencies" ("Stripe enforces a minimum payment amount… 0.50 USD") and Charges/Payment Intents API reference ("The minimum amount is $0.50 US or equivalent in charge currency"). https://docs.stripe.com/currencies, https://docs.stripe.com/api/charges
- Stripe refund fee kept: Stripe docs, "Refund and cancel payments" ("Stripe's processing fees from the original transaction aren't returned"); reversal exception for refunds issued shortly after the charge. https://docs.stripe.com/refunds
- Trial length norms: ChartMogul/ProductLed survey of 200 products, Jan 2026 (62% 14-day, 14% 7-day, 14% 30-day); Customer.io (7–14-day trials outperform 30-day by 71%; 7 days fits low-price B2C with fast time-to-value). https://customer.io/learn/product-led-growth/free-trial-length, https://maze25.com/blog/how-long-should-a-free-trial-be
- ProofSnap (closest niche rival, pages checked Nov 2026): 7-day free trial, credit card required, on every plan ($8.99/$16.99/$28.99 per month); Standard SnapPack $4.99 one-time for 10 captures, no expiration; eIDAS SnapPack $14.99/5 stamps ($3.00/stamp); free sandbox 50 watermarked test captures, no card. https://getproofsnap.com/
- Social Catfish: 3-day trial $5.73, then $27.48/mo auto-renew (100 searches/mo). Hunchly: $169/yr, 30-day trial. Deleted Tweet Finder: free search/preview, 1 credit per record to unlock. (From `~/workspace/research_notes/wayback-social-competition-20261126-1841/report.md`, 2026-11-26.)
- Stripe fees used for net-kept math: 2.9% + 30¢ per successful domestic card payment (pricing.yaml fees block).
