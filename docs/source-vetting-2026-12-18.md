# Source vetting trace — invisible-web / find-people (#155)

Rule (John, 2026-12-18): free first, no spam/upsell, no sign-up.
Failing any = rejected with reason. Public archived only; no
location/private/people-search; no paid until customers; public UI
never names/links upstream. Registry in code:
`functions/_lib/source-registry.js` — a source cannot be enabled
unless vetting passes; rejected candidates stay disabled there.

## Applied (passing, already/now in)
- Wayback CDX, Arquivo.pt full-text+CDX (language/site/type now
  exposed, #153/#154), Ghostarchive exact-URL, Common Crawl index.
  All free APIs, no account. Live probes 2026-12-18 recorded in
  issue #152 (Arquivo language+site 200; Common Crawl intermittent
  = didn't-answer state, never zero).
- Google advanced-operator UX pattern (`site:`, quotes, exclusion)
  as interface only — no Google cache claim (not free-available).
- Sherlock/Maigret/UserSearch as pattern reference only (own
  14-network checks; no mass sweeps, no scraping/logging handles).

## Rejected
- archive.ph/archive.today integrated: CAPTCHA/429, no API, trust
  failures. Links-only via aggregator exact-URL, never evidence.
- PageCached as source: no API, unverified cache claims.
- TruePeopleSearch/Zaba/SPYTOX/192/Melissa/voter/Zillow/cell
  lookup/public-records: people data, upsells, FCRA/ethics.
- Torch/Ahmia/onion: dark web, out of scope.
- Perma.cc/Archive-It: account/paid/institutional.
- DuckDuckGo/SearXNG dependency: metasearch ToS/rate/challenge.

## Deferred (off-mission or unverified)
OpenCorporates (403 probe), USA.gov, DOAJ (200, academic),
WWW Virtual Library, Elephind/Veridian, USPTO, FamilySearch,
WhatsMyName dataset (CC BY-SA, frozen).

Deferred national-archive/Memento probe (2026-12-19, 8 tested):
1 pass — NDL Japan WARP (TimeMap, 222 captures for ndl.go.jp,
clean answered-empty; adapter `functions/api/warp.js`, registry
id `warp`). Didn't-answer (not zero): UK Government Web Archive
(WAF 405), Australian Web Archive (bot check 307), Library of
Congress (no documented API, 403), MemGator public (404/timeout).
Rejected: UK Web Archive legal deposit, Memento Time Travel
(shut down 2025-09-05), Stanford SWAP, Library/Archives Canada.
All recorded disabled/enabled in the source registry.

Any new source must pass: free, no spam, no signup, public
archived, API/ToS allows our use, rate limits documented, live
probe recorded in the registry manifest before enabling.
