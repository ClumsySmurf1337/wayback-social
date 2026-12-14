# Data sources verification — 2026-12-14 (live probes, ~15:56 EST)

Probe: `scripts/probe_sources.py` (repeatable). Internal names only;
public UI says "ArchiveCheck index".

| Source | In web search? | Live probe | Timing |
|---|---|---|---|
| Wayback CDX | yes, all 14 nets, patterns parallel | exact URL 200 rows; prefix scan 200 but slow | exact 3.5s, prefix 50s |
| Arquivo.pt CDX+keyword | yes (X/Bluesky/Mastodon handle, keyword all) | 200 both | 7–9s |
| Ghostarchive | yes (X/Bluesky, exact URL any) | 200 search page | 1.6s |
| Common Crawl | yes, all nets prefix | direct index disconnects from VM; proxy 521/504 earlier | flaky |
| MemGator (self-hosted) | **added**: exact-URL mode `/api/memgator` | was 530 (stack down after VM restart) → stack restarted, timemap 200 mementos incl. archive.today from 2008 | 6.5s |
| Bluesky live | **added**: `/api/live-posts` merged rows | profile+feed 200 | ~1.3s |
| Mastodon live | **added**: `/api/live-posts` merged rows | lookup+statuses+RSS 200 | ~1s |
| oEmbed X/YouTube/TikTok | live/deleted verdict (live-check) | 200 all three | 0.7–1.6s |
| archive.today | via MemGator mementos (direct disconnects) | in timemap | — |
| RSS | CLI only (Mastodon/Tumblr/Medium) | Mastodon RSS 200 | 1.2s |

## Dead-end fixes shipped with this
- CDX proxy: 120s×3 attempts → **50s total budget**, no retry after timeout.
- Arquivo proxy 120s→35s, Ghostarchive 120s→25s, CC 15s→12s/attempt.
- Client: source timeouts 35–45s (was 120s), no client retry on 504,
  single search sources run **parallel (concurrency 3)**, not serial.
- Partial results: any source answering renders rows; all-fail only
  then shows retry. Broad: 90s/network, primary 60% + fallback reserve.

## Honest limits
- CDX prefix scans are the slow part (50s @jack); exact-URL is fast.
- Common Crawl index currently unreachable/flaky — counted as
  didn't-answer, never fake 0. Re-probe before marketing claims.
- MemGator lives on the VM tunnel; VM restart kills it (530) —
  `ops/memgator/stack.sh restart` recovers; healthcheck timer should
  be reinstalled (`install-systemd.sh`, needs sudo session).
