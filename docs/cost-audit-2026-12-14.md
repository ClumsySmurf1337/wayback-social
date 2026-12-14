# Cloudflare cost audit — 2026-12-14

Plain answer: at ~9k Worker requests / 2 days this site is nowhere near a
fortune. That is ~4,500/day against the Workers Free allowance of
100,000/day shared across the whole account (Pages Functions count as
Workers requests; static assets are free/unlimited). On Free, exceeding
the cap stops Functions until midnight UTC — it does not bill overage.
If the account is on Workers Paid ($5/mo, 10M requests/mo included,
then $0.30/M), 9k/2days ≈ 135k/mo is ~1.4% of the included amount.

## Measured (Cloudflare API, 2026-12-12 → 14)
- Zone northforgelabs.dev: Free Website plan. Account subscription
  endpoint not readable with connector scopes — Workers Paid vs Free
  NOT confirmed; check Billing in dashboard.
- Standalone Workers (other projects: meterlane/migratelane/jobquiver):
  ~5,271 requests in the window. The 9k John saw is account-wide,
  not ArchiveCheck alone; all projects share one quota.
- deletedproof hosts: 2,342 requests total, 916 /api/* (cdx 434,
  config 237, commoncrawl 179, arquivo 42, ghostarchive 24).
- D1 wayback-social-licences: 217 KB. R2 deletedproof-packs: 0 objects.
  No KV namespaces. WAF rate limit live: /api/* 30 req/10s/IP.

## Per-search Function calls
- Single network: 1–3 CDX pattern calls + fallback sources + one
  client retry. Broad (all 14): 20 primary pattern calls + arquivo/
  ghostarchive specialists, commoncrawl only if zero. CDX proxy
  retries upstream ≤3× (subrequests, not billed requests).
- No polling, no cron, no setInterval in web/ or functions/.
- D1: rate-limit counter write per proxy hit; tier/brand reads small
  and brand-cached 60s. Free D1: 5M rows read + 100k written/day, 5 GB.
  Account already has 10 D1 databases = Free maximum.
- R2 packs: quota-gated (5–100/mo by tier, ≤10 MB), lifecycle expiry.
  Free: 10 GB, 1M Class A + 10M Class B ops/mo. R2 is pay-as-you-go
  past free — no hard cap; current usage zero.

## Runaway risks
1. Root _middleware.js with no _routes.json invoked a Function for
   EVERY request including JS/CSS/images (static should be free).
   FIXED locally 2026-12-14: web/_routes.json excludes static
   extensions; /api/config now public max-age=60 (was no-store, one
   invocation per page load). Tests: tests/test_cost_guards.py.
   NOT pushed/deployed yet — verify branding + API after deploy.
2. Turnstile OFF + anonymous search: a distributed bot could burn
   the 100k/day free quota (site search stops, no bill on Free;
   small bill on Paid). WAF 30/10s/IP and anon 300/hr/IP cap one IP,
   not many IPs. Re-enable Turnstile before marketing.
3. Other projects on the account share the quota/bill.
4. Pages builds: 500/mo Free — frequent pushes count.

## Recommended caps/alerts
- Confirm Workers plan in Billing; if Paid, set a Workers spending
  limit (new Nov 2026, Billing) e.g. $10 and a usage alert at 50%.
  If Free, no overage bill is possible for Workers/D1; R2 is the
  only pay-as-you-go piece — keep pack quotas/lifecycle as-is.
- Re-enable Turnstile; keep WAF + D1 rate limits.
- Optional global daily anonymous-search cap in D1 before launch.
