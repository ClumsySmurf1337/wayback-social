# PageCached sources vs ArchiveCheck — 2026-12-18

PageCached (pagecached.com, fetched 2026-12-18) checks: Google Cache,
Bing Cache, Yahoo Japan Cache, Wayback Machine, Archive-It,
Archive Today, Arquivo. Footer also names Webcitation/Gigablast (stale).

| PageCached source | Ours? | Verdict |
|---|---|---|
| Google Cache | No | Dead — retired Feb/Sep 2024, cache: operator off. Not claimable. |
| Bing Cache | No | Dead — removed Dec 11 2024. |
| Yahoo Japan Cache | No | Dead — removed from cache tools 2024, buttons gone. |
| Wayback Machine | Yes — CDX, all 14 networks | Already core. |
| Archive Today | Yes — links-only via MemGator exact-URL | Already, policy-limited. |
| Arquivo | Yes — CDX + keyword | Already core. |
| Archive-It | No | **Not viable broad/free now:** CDX/C API exists free/no key, but `/all` aggregate endpoint blocked (DDoS, docs warn; probe 2026-12-18 `wayback.archive-it.org/all/timemap/cdx` → 403, collection 4399 → 403 from VM). Remaining access is per-collection-ID, institutional coverage, empty for arbitrary social URLs. Revisit if /all unblocks; then exact-URL only, own viewer, never name source in UI. |
| Webcitation / Gigablast | No | Dead services. |

Ours beyond PageCached: Ghostarchive, Common Crawl, MemGator
aggregation, Bluesky/Mastodon live, oEmbed (X/YT/TikTok), Reddit
Arctic Shift, RSS live (Tumblr/Medium/Pinterest/YT).

**Added: none — no viable free source in PageCached's list we lack.**
Free-sources-only rule stands; didn't-answer never shown as zero.

## Single foundation / brand-by-subdomain (verified in code)
One codebase, one HTML set (10 pages), `web/brands.json` SSOT →
`scripts/sync_brands.py` → `web/branding.js` + `functions/_lib/brands.js`,
middleware swaps name/logo/favicon/title/colors by hostname only:
archivecheck=ArchiveCheck #454cd0, deletedproof=DeletedProof #53dacb,
handlehistory=HandleHistory #91c5ff, posttrace=PostTrace #d1adff,
pastproof=PastProof #e3b66c. Features/sign-in/account identical.

## #138 current
"Old layout screenshots — by brand subdomain (161 embeds)", grouped
by brand/subdomain in main body, expanded inline, read back 2026-12-18.
https://github.com/ClumsySmurf1337/wayback-social/issues/138
