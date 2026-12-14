# Coverage audit 2026-12-12 — "(failed)" networks

Bug: X / Instagram / Facebook showed `(failed)` in all-network search.

## Root cause
All-network (broad) search queried **only the primary CDX index** per
network (`web/modes.js checkNetwork`), unlike single-network search
(`web/console.js`) which merges every source. Big prefixes
(`twitter.com/{id}/status/*`, `instagram.com/{id}/*`,
`facebook.com/{id}/*`) are the slowest CDX queries and the ones that
time out / 504 — and with no fallback, `count===0 && failedPatterns>0`
marked the whole network failed.

## Sources actually queried (web)
| Source | Single | Broad before | Broad after |
|---|---|---|---|
| Primary CDX | 14 nets | 14 | 14 |
| Broad crawl (CC) | 14 | 0 | fallback, 14 |
| Full-text (Arquivo) | X/Bluesky/Mastodon | 0 | fallback, 3 |
| Social (Ghostarchive) | X/Bluesky | 0 | fallback, 2 |
| MemGator | CLI only, not web | 0 | 0 (unchanged) |
| Live/oEmbed | live-check diff only | 0 | 0 (unchanged) |

Fallback runs only when the primary check found nothing, so the
common path costs no extra requests. A fallback answering empty also
clears "failed" (checked, no captures in range). UI copy is now
"(didn't answer)", never source names.

## Username-not-in-URL limits (honest, unchanged)
- Instagram post/reel URLs are `/p/<code>/`, `/reel/<code>/` — no
  username; only profile-subtree captures match a handle.
- Facebook posts are `/<page>/posts/<id>` or `story_fbid=` — page
  handles match, personal numeric IDs don't.
- YouTube videos are `/watch?v=` — only `@handle`/`channel/` subtree.
- Pinterest pins are `/pin/<id>/` — only board/profile subtree.
These need keyword/full-text (Pro) or exact post URL mode; the UI
must not promise per-handle completeness there.

## Benchmark note
VM egress to prod/archive.org is blocked (Cloudflare 1010), so live
per-pattern numbers must come from the browser E2E after deploy:
search @jack all-networks, record per-network count/didn't-answer
before (X/IG/FB failed) vs after.

## @pillowmint zero-results (2026-12-12)

API captures exist 2013/2014/2016; prod UI showed 0. Root cause is
the free date window: default range is last 2 years and free is
clamped server-side to 2 years, so pre-2024 captures are excluded
by design, not a pattern bug. Zero-results copy already says widen
the range (all-time: Starter+). No code change; verify with a
Starter account / all-time range before treating as a search bug.
