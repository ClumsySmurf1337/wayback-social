# wayback-social

Retrieve **archived social-media posts from the Wayback Machine**, for all
social networks — not just Twitter.

A generalised version of
[claromes/waybacktweets](https://github.com/claromes/waybacktweets)
(Twitter-only, GPL-3.0). Same idea, same CDX API, same field naming
(`archived_*` / `parsed_*` / `available_*`): a network registry turns a
handle into CDX `url` patterns, one generic client/parser/exporter does
the rest, and a CLI takes the network as an argument.

## What changed vs waybacktweets

| | waybacktweets | wayback-social |
|---|---|---|
| Networks | X/Twitter only | 14: X, Instagram, Facebook, TikTok, YouTube, Reddit, LinkedIn, Threads, Bluesky, Mastodon, Pinterest, Tumblr, Twitch, Medium |
| Query | `twitter.com/{user}/status/*` | per-network patterns; X queries `twitter.com` **and** `x.com`, merged + de-duplicated |
| Text recovery | Twitter oEmbed only | oEmbed where it exists (X, YouTube, TikTok, Reddit) + archived-snapshot `<title>` / `og:description` fallback + replay visible-text extraction (`id_` replay, stdlib HTML parser) |
| Export | CSV / JSON / HTML (pandas) | CSV / JSON / JSONL / HTML, stdlib only — no pandas |
| Input | username only | `NETWORK HANDLE`, `--url <full post url>` (auto-detects network), `r/<subreddit>` for Reddit, `--instance` for Mastodon |
| Library | `WaybackTweets`, `TweetsParser`, `TweetsExporter` | `query_cdx` / `query_many`, `PostsParser`, `export_all`, `get_network` |

## Install

```bash
pipx install .            # from this folder, or
pip install -e .          # dev install
# needs Python 3.10+, click, requests, rich (no pandas)
```

## CLI

```bash
wayback-social networks
wayback-social archive x jack
wayback-social archive tiktok @tiktok --from 20220101 --to 20231231 --limit 100
wayback-social archive instagram nasa --limit 50 --no-fetch-text
wayback-social archive youtube @NASA --no-fetch-text
wayback-social archive reddit spez --format json
wayback-social archive reddit r/technology --limit 20
wayback-social archive mastodon gargron --instance mastodon.social
wayback-social archive bluesky nasa.bsky.social --limit 20
wayback-social archive --url https://www.instagram.com/p/C-a6bDVy7hz/
```

Options (mirroring the original where they apply):

```
-c, --collapse urlkey|digest|timestamp:XX   collapse duplicates
-f, --from DATE        --to DATE            YYYYmmdd date range
-l, --limit INTEGER    -rk, --resumption-key TEXT
-mt, --matchtype exact|prefix|host|domain
--format csv|json|jsonl|html|all   (repeatable, default: all)
--out-dir DIR          --fetch-text / --no-fetch-text   (default: on)
--workers N            -v, --verbose
--plan free|starter|pro|studio     (default: free — enforces caps)
--live-check           (archive only, experimental: live/deleted/unknown per post)
```

Output files land in the current directory (or `--out-dir`):
`{network}_{identifier}_{YYYYmmddHHMMSS}.csv|.json|.jsonl|.html`

Large queries: use `--limit` + the printed **Resumption Key** with
`--resumption-key` to page through, exactly like the original.

## Live crawling + other archives (new in v1.5.0)

Is it still up *right now*? Public routes only, no login, no account
access — and every network gets an honest label (`live` / `not-found` /
`login-walled` / `unavailable`). Reddit live was re-verified dead
(old.reddit.com JSON: 302, then connection failed).

```bash
wayback-social live bluesky bsky.app          # profile + latest posts (AT Protocol, no key)
wayback-social live mastodon Mastodon         # public API + RSS (300 req/5 min)
wayback-social live x jack --export x_jack_20261126.csv   # cross-check an archive export via oEmbed
wayback-social rss https://mastodon.social/@Mastodon.rss  # any public RSS/Atom feed
wayback-social sources                        # every archive + live source, probed live
wayback-social arquivo "jack"                 # Arquivo.pt full-text search (Pro keyword fallback)
wayback-social cc https://twitter.com/jack/status/20      # Common Crawl: queues a job, never blocks
wayback-social cc --check cc_job_*.json       # fetch the queued job later
wayback-social evidence x_jack_20261126.csv   # evidence-pack ZIP (Studio only)
```

`live --export` cross-checks archived posts against the live site
(Bluesky/Mastodon feed verdicts, X/YouTube/TikTok oEmbed, login-walled
networks report `unknown` — never counted as deleted). Listing/profile
rows with no post id are skipped and counted, because oEmbed 404s on
them and would fake "deleted" verdicts.

Other archives, one interface (`search_archive` in `archives.py`):
Wayback CDX (baseline), Arquivo.pt (the only archive with full-text
search; ≥1-year embargo, PT-weighted, and flaky — a failed call falls
back to the Wayback result instead of inventing one), Ghostarchive
(search-page parse, experimental — verify each link before citing
it), MemGator via `MEMGATOR_URL` (the public Memento aggregator is
dead; run MemGator yourself), Common Crawl (async jobs only — the
index 404s/504s on single posts, so a job that finds nothing says
"empty").

## Web app (single page — host it anywhere)

`web/index.html` + `web/config.js` is a self-contained single-page app:
live CDX search in the browser (network picker, handle, date range,
results table, CSV/JSON download in-page), plus pricing packs with
buy buttons. **New in v1.5:** a licence-key box (key stored in
localStorage, never sent anywhere; tier badge; Free caps enforced in
the browser — 25 captures/search, 3 networks in broad search, CSV
only, JSON gated to Starter+), and `web/dashboard.html` — a
local-first dashboard (usage this month, evidence reports used vs
plan, search history with re-run links, licence box; nothing is
uploaded). Licence verification is offline HMAC-SHA256 in
`web/licence.js`, mirroring `licence.py` (demo secret only — the page
says so; production keys verify server-side). On the deployed site
the browser search goes through `functions/api/cdx.js`, a Pages
Function that proxies CDX same-origin — archive.org sends no CORS
headers, so a direct browser search fails there (verified live
2026-11-26). Host it on Cloudflare Pages (see
`docs/cloudflare-deploy.md`) — GitHub Pages / Netlify work too, but
without the proxy the live search falls back to demo data.

```bash
# GitHub Pages from this repo: Settings → Pages → deploy from /web
```

Pricing lives in one place, **`pricing.yaml`** — the single source
of truth. To change a price or a cap, edit that file and run
`python scripts/sync_pricing.py`, which regenerates
`wayback_social/plans.py` and `web/config.js` (and fails loudly with
`--check` if they drift). Until real links replace the `REPLACE_*`
placeholders in `web/config.js`, Buy buttons explain that checkout
isn't connected yet instead of taking money.

**Launch pricing** (first 90 days or 500 buyers, then regular prices
apply): Starter $9, Pro $19, Studio $49, Bundle $59.
**Regular prices:** Starter $19, Pro $29, Studio $99, Bundle $147.
Studio is a **finite pack**: 10 evidence-pack reports included,
200 targets/batch, 25,000 captures/search, 10,000 text fetches,
5 seats. Every tier has a stated cap.

| Pack | Launch price | Regular price | What's in it |
|---|---|---|---|
| Free | $0 forever | $0 | 25 captures/search, 3 networks per broad search, 3 targets/batch, text for 5 posts, CSV export |
| Starter | $9 one-time | $19 | 250 captures/search, 7 networks, 10 targets/batch, text for 100 posts, CSV + JSON export, deleted-only diff |
| **Pro Pack** | **$19 one-time** | $29 | 2,500 captures/search, all 14 networks, 50 targets/batch, deleted-only diff + live check, text for 1,000 posts, keyword search, all export formats |
| Studio | $49 one-time | $99 | 25,000 captures/search, all 14 networks, 200 targets/batch, text for 10,000 posts, **10 evidence-pack reports**, 5 seats, commercial licence |
| **All-in Bundle** | **$59 one-time** | $147 | Every pack, Studio-level caps. Regular total $147 (Starter $19 + Pro $29 + Studio $99) — the launch bundle is **60% off**. |
| Text-fetch top-up | $15 (500 credits) | $15 | 500 replay-text fetches, added to any paid pack, never expires |

Cheaper than the subscription rivals, on purpose: Social Catfish is
$27.48/mo after a $5.73 trial, Spokeo $19.95/mo, Hunchly $169/yr,
Pagefreezer from $1,500/yr. Pro launch ($19) costs less than one
month of Social Catfish — and never bills again. Net kept after fees
(launch / regular): Paddle 5%+50¢ keeps $8.05 / $17.55 on Starter,
$17.55 / $27.05 on Pro, $46.05 / $93.55 on Studio, $55.55 / $139.15
on the Bundle, $13.75 on the top-up; Stripe 2.9%+30¢ keeps $8.44 /
$18.15, $18.15 / $27.86, $47.28 / $95.83, $56.99 / $142.44, $14.27.
See `web/config.js` for the full fee math (generated from
`pricing.yaml`).

## Feature chart — every pack, side by side

The same table is rendered on the web page from `web/config.js`
(`FEATURE_CHART`, generated from `pricing.yaml`).

| Feature | Free $0 | Starter $9 | Pro $19 | Studio $49 | Bundle $59 |
|---|---|---|---|---|---|
| Captures per search | 25 | 250 | 2,500 | 25,000 | 25,000 |
| Networks per broad search (find) | 3 | 7 | All 14 | All 14 | All 14 |
| Batch targets per run | 3 | 10 | 50 | 200 | 200 |
| Replay-text fetches per search | 5 | 100 | 1,000 | 10,000 | 10,000 |
| Exports | CSV | CSV + JSON | CSV + JSON + JSONL + HTML | CSV + JSON + JSONL + HTML | CSV + JSON + JSONL + HTML |
| Deleted-only diff | — | ✓ | ✓ | ✓ | ✓ |
| Replay text fetch | ✓ | ✓ | ✓ | ✓ | ✓ |
| archive.today / Ghostarchive fallback links | ✓ | ✓ | ✓ | ✓ | ✓ |
| Keyword search (over fetched text) | — | — | ✓ | ✓ | ✓ |
| Evidence-pack reports included | — | — | — | 10 | 10 |
| Seats | 1 | 1 | 1 | 5 | 5 |
| Commercial use | — | — | — | ✓ | ✓ |
| Support | Community | Community | Community | Priority (human inbox, 48h) | Priority (human inbox, 48h) |

## Plans — capped free tier (new in v1.2.0, licence keys in v1.3.0)

Every command takes `--plan free|starter|pro|studio` (default `free`)
or `--licence KEY` (see "Licence keys" below). Caps are enforced,
not just printed:

| Plan | captures/archive | networks/find | targets/batch | text fetch | evidence reports | seats |
|---|---|---|---|---|---|---|
| free | 25 | 3 | 3 | 5 posts | 0 | 1 |
| starter | 250 | 7 | 10 | 100 posts | 0 | 1 |
| pro | 2,500 | 14 | 50 | 1,000 posts | 0 | 1 |
| studio | 25,000 | 14 | 200 | 10,000 posts | 10 | 5 |

The plan and its caps are printed at the start of every run, and a
clamped `--limit` is reported ("capped to 25 on the free plan").
Caps come from `pricing.yaml` — edit it and run
`scripts/sync_pricing.py` to change them.

## Licence keys (new in v1.3.0)

Paid packs unlock by licence key, format
`DP1-<TIER>-<16 random chars>-<8 hex checksum>`, e.g.
`DP1-PRO-ABCDEFGHIJKLMNOP-1a2b3c4d`. The checksum is HMAC-SHA256
over the tier + random part, keyed by a secret — this v1 scheme is
the **dev/offline equivalent** of the production design (Ed25519
keys minted by a Cloudflare Pages Function on the Paddle webhook,
verified with a baked-in public key; see
`docs/storage-auth-plan.md`, addendum at the end). A symmetric HMAC
means anyone holding the secret can mint keys, so the secret must
never ship to buyers or land in the repo.

```bash
# Mint a key (dev-only — needs the secret in the environment):
WAYBACK_SOCIAL_LICENCE_SECRET=<secret> wayback-social licence make --tier pro --email buyer@example.com
# Verify a key (needs the same secret, from the env var or from
# ~/.config/wayback-social/licence.key):
WAYBACK_SOCIAL_LICENCE_SECRET=<secret> wayback-social licence check DP1-PRO-...

# Use a key — its tier's caps override --plan:
wayback-social archive x jack --licence DP1-PRO-... --limit 5000
wayback-social find clumsysmurf --licence DP1-STUDIO-... --networks x,instagram
```

A Bundle purchase mints a **Studio** key (bundle caps are
Studio-level). Without a secret on the machine, `--licence` fails
with instructions instead of silently falling back to free caps.

## Deleted-only diff (new in v1.1.0, export diff + live check in v1.2.0)

Which archived posts are gone from the live site — the evidence pack:

```bash
wayback-social diff x jack --limit 20
wayback-social diff x jack --limit 20 --only deleted
wayback-social diff --url https://twitter.com/jack/status/20
# compare two exports instead (no network):
wayback-social diff old.json new.json --format json
wayback-social diff old.csv new.csv --only deleted
# or live-check right inside archive (experimental, best-effort):
wayback-social archive x jack --live-check --limit 20
```

`diff OLD NEW` lists posts in the old export missing from the new
one ("removed", with first/last archived dates), plus added/kept.
Listing/profile rows with no post ID are skipped — they are not posts.
`archive --live-check` adds `live_verdict` / `live_http_status` /
`live_final_url` / `live_checked_at` to every exported row: `live`,
`deleted` (404/410, or X oEmbed 404), or `unknown` (login wall /
rate-limit / error — never counted as deleted). Rows with no post ID
are marked `not-a-post` and not checked.

Archives the account, dedupes to the latest capture per post, checks
each post live, and reports `live` / `deleted` / `unknown` per post,
with the Wayback snapshot link kept on every row so a deleted post
is still viewable. `unknown` (401/403/429/5xx, login redirect,
timeout) is **never** counted as deleted — login-walled networks
would otherwise fake deletions. Non-post captures (profile/listing
pages with no post ID) are skipped and counted separately.

Live-tested 2026-11-26: `diff x jack --limit 20` → 40 captures,
23 non-post rows skipped, 9 posts: 5 live, 4 deleted (incl. the
sequential placeholder IDs 1 / 10 / 1000 / 0123456789, which 404 —
a 404 means "not live now", not proof it was ever a real post);
`diff --url …/jack/status/20` → 1 post, live. Two bugs the live
test caught are fixed and covered by tests: doubled slashes in CDX
URLs (`//jack//status//20`) are now normalised, and the X oEmbed
tie-breaker only runs on 401/403/429 or a login redirect, never on
a 5xx (it 404s on malformed URLs too).

## Broad search + market presets

One handle, every network at once — plus a preset for what you're
actually trying to do:

```bash
wayback-social find jack                    # all 14 networks
wayback-social find jack --preset catfish --fetch-text
wayback-social find someone --preset relationship
wayback-social find acme --preset brand --keyword launch --fetch-text
wayback-social presets                      # catfish, relationship, brand, hiring, legal, journalist, researcher
```

`find` writes one export set per network where the handle exists, plus
`find_<handle>.json` (which networks, oldest/newest capture). Presets
narrow the networks, set the export formats, and print a checklist —
catfish and relationship presets also print their limits in the
output: **public archived posts only, no DMs, no location, no account
access.** A match proves a public post existed; it does not prove who
is messaging you, or what happened off the record. For catfish, also
reverse-image the profile photo separately (Google Lens / TinEye) —
Wayback has no image search.

## Checkout: swappable, testable

Buy buttons in `web/` read `web/config.js` → `CHECKOUT.provider`
(`paddle` by default — Paddle is merchant of record, so tax/VAT and
licence delivery are handled; 5% + 50¢, you keep $17.55 on the $19 Pro
launch price and $46.05 on the $49 Studio launch price). Swap without editing code:

- `?checkout=stripe` (or `paddle` / `gumroad` / `email`) — test one provider
- `?ab=paddle-stripe` — split visitors 50/50, sticky per session

One switch changes every Buy button. Replace the `REPLACE_*` links
with real Paddle / Stripe / Gumroad links; until then buttons
explain checkout isn't connected yet. See `web/config.js` for fees.

**Do not use Lemon Squeezy** (corrected 2026-11-26, verified live):
it closed to new sign-ups 16 Nov 2026 and stops processing 31 Mar
2027. Stripe Payment Links are the margin-maximising alternative
(2.9% + 30¢, you keep $18.15 / $47.28 on $19 / $49, but tax + delivery are yours).

## SEO + hosting (Cloudflare Pages)

- `web/index.html` — title (67 chars), meta description (147 chars),
  Open Graph + Twitter card, canonical, JSON-LD `SoftwareApplication`
  with offers for all 4 paid tiers.
- `web/robots.txt`, `web/sitemap.xml` — submitted to Google Search
  Console + Bing Webmaster Tools after deploy (free).
- `scripts/seo_check.py <url>` — 12-point SEO health check (stdlib
  only); run after every deploy. 12/12 pass on local server 2026-11-26.
- `docs/seo-plan.md` — keywords, page structure, first 10 content
  pieces, free tools, how to win.
- `docs/seo-monitor.md` — the 15-minute weekly routine (Search
  Console is the free rank tracker).
- `docs/cloudflare-deploy.md` — exact Cloudflare Pages steps (connect
  GitHub repo, build output `web/`, no build command), custom domain +
  subdomains (`app.` / `verify.` / `osint.` / `legal.`) sharing the one
  Paddle backend, free Cloudflare Web Analytics.
- `wrangler.toml`, `web/_headers`, `web/_redirects` — Pages config,
  security headers, subdomain-ready redirects.

Cloudflare is **connected** (clumsysmurf30@gmail.com): Pages project
`deletedproof` deploys from GitHub `main` (output `web/`, no build
command) and serves `deletedproof.pages.dev` plus the five
`*.deletedproof.northforgelabs.dev` test domains (apex, `app.`,
`verify.`, `osint.`, `legal.`) — all verified live 2026-11-26.
Production domain `deletedproof.com` is not bought yet. The CDX
proxy in `functions/api/cdx.js` deploys with the same Pages project.

## Batch mode (Pro workflow)

Archive a whole watchlist from one file, one `NETWORK IDENTIFIER` per line:

```bash
# watchlist.txt
x jack
instagram nasa
mastodon gargron mastodon.social
reddit r/technology

wayback-social batch watchlist.txt --limit 100 --out-dir out/
# → one export set per account + batch_summary.json
```

## Library

```python
from wayback_social import query_many, PostsParser, export_all, get_network
from pathlib import Path

net = get_network("x")
rows, resume_key = query_many(net.cdx_urls("jack"), limit=100)
records = PostsParser(rows, net, "jack").parse(fetch_text=False)
export_all(records, "x", "jack", Path("."), ["csv", "json", "html"])
```

Fields per record: `network, identifier, post_id, archived_urlkey,
archived_timestamp, parsed_archived_timestamp, archived_post_url,
parsed_archived_post_url, original_post_url, parsed_post_url,
available_post_text, available_post_title, available_post_author,
available_post_is_repost, archived_mimetype, archived_statuscode,
archived_digest, archived_length, resumption_key,
fallback_archive_today_url, fallback_ghostarchive_url`
(plus `live_verdict, live_http_status, live_final_url, live_checked_at`
when `--live-check` is used). The fallback links point at
archive.today (`/newest/<url>`) and Ghostarchive search for the same
post — the two archives that cover what Wayback misses.

## Honest limits — read this before trusting a result

Wayback archiving is **very uneven by network**, and this tool cannot
fix that. It reports what CDX has; empty / text-less results are usually
the archive, not a bug.

- **Good:** X, Reddit, Bluesky, Mastodon — post URLs embed the user, captures are plentiful.
- **Moderate:** Instagram, Facebook, TikTok, Threads, YouTube, Tumblr, Twitch — archived, but JS / login walls mean many snapshots are shells with no text.
- **Poor:** LinkedIn, Pinterest, Medium — thin, login-walled archives.
- **Post URLs that don't contain the username can't be listed per-user
  via CDX** — YouTube `watch?v=`, Instagram `/p/<code>`, Pinterest
  `/pin/<id>`. For those, the tool returns channel/profile snapshots;
  use `--url <full post url>` for a specific post.
- **CDX is slow.** archive.org queries can take 20–60s and occasionally
  time out. Start with `--limit 20 --no-fetch-text`, then widen.
- **`available_post_text` is best-effort.** oEmbed only exists for
  X / YouTube / TikTok / Reddit; Instagram/Facebook oEmbed is deprecated
  or needs a token. When live text can't be recovered, the CDX row
  (URL + timestamp + archived snapshot link) is still saved — that
  record is the point.
- Deleted posts stay deleted in the live check, but their archived
  snapshot link still works. Respect robots / ToS and people's privacy;
  this is an OSINT/research tool, same as the original.

## Testing against live CDX

Offline smoke tests (no network):

```bash
python -m pytest tests/ -q
```

Live (slow — archive.org, ~30–60s per query):

```bash
wayback-social archive x jack --limit 5 --no-fetch-text -v
wayback-social archive instagram nasa --limit 5 --no-fetch-text -v
wayback-social archive --url https://www.instagram.com/p/C-a6bDVy7hz/ --no-fetch-text -v
```

Verified live 2026-11-26 (this machine, CDX `--no-fetch-text` unless noted):
- `archive instagram nasa --limit 5` → 15 captures, all 4 formats saved.
  (3 patterns × 5; CDX also returns an empty `[]` row per query — the
  tool skips it. A live-test bug: that row used to crash the merge sort.)
- `archive x jack --limit 5` → 10 captures (twitter.com + x.com, merged).
  Earliest rows are bare `/status` redirects (post_id empty) — CDX
  returns oldest first; use `--from` / `--collapse urlkey` for real tweets.
- `archive --url https://twitter.com/jack/status/20` → 1,928 captures
  for that one tweet. With `--limit 1` + fetch-text (default on), the
  oEmbed path recovered the text: **"just setting up my twttr"**,
  author `jack (@jack) March 21, 2006`.
- Earlier raw probes in the same session: Instagram `nasa/p/*` returned
  captures (e.g. `20250815162239 …/p/0DaRQFIaDG/`, 301;
  `20251228182904 …/p/5HTXKMoaFL/`, 200); Twitter / TikTok / Reddit
  probes timed out empty at 20s — CDX flakiness, not a pattern error;
  retry with a longer timeout.

Verified live 2026-11-26 (v1.2, this machine):
- `archive x jack --limit 2 --no-fetch-text` (free plan) → 4 captures
  (all bare `/status` listing rows — CDX returns oldest first), plan
  note + resumption key printed, JSON saved with fallback links.
- `find clumsysmurf --networks x --limit 1` → 1 capture, "found on
  1/1 networks: x". (`find johnmakesapps` = 0 captures on X, per the
  naming research — handle has no archived X posts.)
- `diff x clumsysmurf --limit 2 --no-fetch-text` → 2 posts, both
  classified **deleted** (X oEmbed 404). Caveat: oEmbed also 404s for
  protected/unavailable accounts, so "deleted" means "not publicly
  retrievable", not proof of a deliberate delete.
- `archive x jack --live-check` → live fields written; listing rows
  marked `not-a-post`.
- Replay text: `fetch_replay_text(twitter.com/jack/status/20,
  20060321212430)` → **"just setting up my twttr"** recovered from the
  2006 replay (first attempt hit a proxy disconnect; retry succeeded —
  archive.org is flaky, retry once before concluding).
- `scripts/seo_check.py` against a local server → 12/12 checks pass.
- `live bluesky bsky.app` → live, did `did:plc:z72i7hdynmk6r22z27h6tvur`,
  928 posts, latest posts listed. `live mastodon Mastodon` → live,
  id 13179, 568 posts, created 2016-11-23. `live x jack --export
  x_jack_20261126.csv` → 0 posts checked, 4 listing rows skipped
  (no post id — the cross-check skip, verified live).
- `wayback-social sources` → wayback ok, arquivo ok, ghostarchive ok,
  memgator not-configured, commoncrawl async-only. `cc --check` on a
  queued job → "empty" (index 404, honest). `rss
  https://mastodon.social/@Mastodon.rss` → live posts returned.
  `arquivo jack` (keyword) → Arquivo.pt dropped the connection
  ("Response ended prematurely"); CLI fell back to the Wayback
  result instead of inventing one.
- `evidence` on the free plan → refused with a clear message
  ("Evidence packs are a Studio feature"). Licence round-trip:
  Python-minted `DP1-PRO-…` verifies in Node and JS-minted keys
  verify in Python; tampered keys fail.
- Evidence pack from a live diff export (`pack_mastodon.zip`,
  3,792 bytes): 1 record, live verdict 1; `unzip` +
  `sha256sum -c manifest.sha256` → all 6 files OK. **Bug found
  by this test:** README.txt told users to run `sha256sum -c
  manifest.json`, but manifest.json is JSON — the pack now ships
  `manifest.sha256` in plain checksum format instead.
- Format gating live: `archive --format html` on the free plan →
  refused, naming Pro and offering CSV (exit 2).
- Diff exports live: same post (limit 2 vs 5) → kept 1;
  status/20 vs status/21 → removed 1, added 1.
- **Live-check bug found and fixed by testing:** `diff --url`
  passed the full post URL to the Mastodon lookup, which 404'd
  and faked "deleted 1" for a live post. `live.handle_from_url`
  now parses the handle + instance from the URL; re-run: live 1,
  deleted 0.
- Arquivo.pt live: `arquivo jack` (CDX) → 5 results incl. post
  `1026984242893357056` (2018-08-09); `--keyword jack` → 5
  results (URL-substring matches, incl. non-post pages);
  `--keyword setting` → 0 results, honest empty.
- Full live end-to-end: `TEST-REPORT.md`.
- Web tiers: `tests/test_web_tiers.py` (11 tests) — licence
  mint/verify in Node, JS caps == `plans.py` for every tier,
  index/dashboard element ids, local-server render + `seo_check.py`
  12/12 against it.
- Full suite: **109 passed, 1 skipped** (`pytest tests/`).
  Playwright e2e (`tests/e2e`, `.venv-e2e`, local server on port
  8901): **31/31 passed** in 45.61s on this VM (dashboard 7,
  licence 6, pricing 10, search 8). Note: `playwright install
  chromium` fails in this VM (egress proxy breaks the download);
  the headless shell was downloaded directly with curl from
  chrome-for-testing into Playwright's cache instead.

## Credits / licence

Based on [waybacktweets](https://github.com/claromes/waybacktweets)
by Claromes (GPL-3.0), idea credited to Tristan Lee (Bellingcat).
This generalised version is also GPL-3.0-or-later. If you publish it,
credit the original and keep the licence.
