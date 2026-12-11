# ArchiveCheck — SEO + free launch marketing plan

Status 2026-12-11. Nothing posted anywhere. All copy below is draft for John to post
from his own accounts. Honest-claims rule for every channel: public archived posts
only; no DMs, no private accounts, no location, no monitoring, no face search, no
verdicts/scores; found ≠ guilty, not found ≠ not real; free search, packs from $9.

Product one-liner: "ArchiveCheck — search archived and deleted public posts across
14 social networks by handle or post URL. Free search, no account needed."
URL: https://deletedproof.northforgelabs.dev

---

## 1. SEO checklist — current state (checked in web/ 2026-12-11)

Done:
- [x] robots.txt — allow all, points at sitemap.
- [x] sitemap.xml — 15 URLs: home, pricing, research, trust, guides index + 10 guides.
- [x] Title + meta description + canonical on index/pricing/research/trust/dashboard.
- [x] Open Graph + Twitter card tags on index; JSON-LD structured data on index.
- [x] Guide content targeting real queries (find deleted tweets, deleted Instagram
      posts, catfish check, evidence pack for lawyers, vs-waybacktweets,
      vs-Social-Catfish, journalist deleted claim, brand monitoring, honest-limits).
- [x] Canonical host locked: deletedproof.northforgelabs.dev.

Gaps to fix (code, no John click needed):
- [x] og:image (web/og.png 1200x630, referenced index+pricing+research+trust+guides 2026-12-11) / twitter:image missing — social shares render text-only. Add a
      1200×630 PNG and reference it on index + pricing + guides.
- [x] Sitemap lastmod (clean URLs + 2026-12-11) stale (2026-11-27) and lists pricing.html/research.html/
      trust.html while clean URLs (/pricing etc.) now serve — update locs to clean
      URLs, bump lastmod on each content change. Dashboard correctly excluded.
- [ ] Per-subdomain titles/meta still static HTML (issue #20) — app./verify./osint./
      legal. share apex title until SSR/middleware rewrite.
- [ ] No google-site-verification / msvalidate.01 meta (expected — verification
      happens in the consoles below; DNS TXT is the better route).

John must click (accounts only he can verify):
1. Google Search Console (search.google.com/search-console): add Domain property
   northforgelabs.dev → copy TXT record → we add it via Cloudflare API → Verify →
   Sitemaps → submit https://deletedproof.northforgelabs.dev/sitemap.xml.
   Also URL-prefix property for deletedproof subdomain if domain property is slow.
2. Bing Webmaster Tools (bing.com/webmasters): "Import from Google Search Console"
   (one click after step 1) or add site + TXT/CNAME → submit same sitemap.
   Bing feeds DuckDuckGo/Copilot answers too.
3. Cloudflare dashboard → deletedproof Pages → Web Analytics: enable (was blocked
   403 via API; dashboard toggle works). Privacy-friendly, no cookie banner needed.
4. After indexing (~1 week): check Search Console Coverage + Queries; fix any
   "discovered not indexed" guides by internal linking from homepage footer.

Ongoing free SEO: one guide per real user question (keep honest-limits tone),
comparison pages vs named competitors (already started), changelog posts.
Never keyword-stuff "Wayback" — trademark + John's source-hiding rule.

---

## 2. Free channels — rules, fit, draft copy

Order = do first. All free; BetaList is now paid-only, listed last for completeness.

### A. Hacker News — Show HN (free, highest upside)
Rules: must be something people can try now, ideally no signup (our free search
qualifies); title starts "Show HN:", no hype/caps/exclamation; never ask for
upvotes/comments; personal account, not brand; stay in thread answering as maker.
**HN bans generated text — John must rewrite the draft in his own words.**
New accounts may be restricted from Show HN; participate first if account is new.
Fit: strong — free tool, open-source repo (GPL), honest-limits angle plays well.
Title draft: `Show HN: ArchiveCheck – search deleted public posts across 14 networks`
First comment draft (rewrite by hand): what it does, free tier caps, what it
deliberately does NOT do (private/DMs/location/monitoring), how verdicts work
(live/deleted/unknown, unknown never counted as deleted), ask for feedback on
false-positive handling.

### B. Product Hunt (free)
Rules: personal account ≥~1 week old, verified email; schedule up to 30 days out,
goes live 12:01am Pacific; never ask for upvotes (ask for feedback/comments);
paid upvotes = removal/ban; one launch per product per ~6 months.
Assets needed: 240×240 logo, ≥2 gallery images 1270×760, tagline ≤60 chars.
Tagline draft: "Find deleted posts & check any handle's history" (48 chars)
Description draft: "Search archived public posts from X, Instagram, TikTok,
YouTube and 10 more networks by handle or post URL. Free search, no account.
Packs from $9 once — no $1 trial that renews. Public posts only: no DMs, no
location, no monitoring."
Maker comment: why built (checking a profile before trusting it), honest limits,
specific feedback ask (which network's coverage feels weakest?).

### C. Indie Hackers (free)
Rules: no formal rulebook; posting access earned by commenting first (or IH Plus);
announcements alone flop — post a lesson/numbers story; product page + milestones.
Fit: good for build-in-public; weaker for end users.
Post draft title: "I built a deleted-post checker because people-search sites
charge $1 trials that renew — here's the pricing math"
Body: competitor pricing teardown (Spokeo/Social Catfish), free-tier cap choices,
$9 one-time vs subscription, what the archive can/can't prove. Link at end.

### D. Reddit (free, strictest — read each sub's rules before posting)
Sitewide: self-promo ≤~10% of activity; disclose you built it; one link, once;
never cross-post same link everywhere.
- r/OSINT (~252k): tool posts gated to fully free + open-source + no self-promo
  since 2025; account ≥6 months + 20 post karma. Our paid tiers likely disqualify
  a tool announcement. Route: participate, answer method questions, mention only
  when it's the honest answer, disclose affiliation. Do NOT launch-post here.
- r/indiehackers: one self-promo post ever, "Self Promotion" flair, framed as
  feedback/critique not advertisement; revenue claims need proof.
- r/SideProject, r/alphaandbetausers: generally allow show-your-project posts;
  check current rules/promo threads first. Fit: moderate.
- Dating-safety / catfish subs: high intent but promo usually banned; only
  helpful comments with disclosure, never a launch post. Risk of ban > reward.
Draft (r/indiehackers / r/SideProject): "I made a free tool to check if a social
handle has deleted public posts (14 networks). Public archived posts only — it
can't see DMs or private accounts, and 'not found' doesn't mean 'not real'.
Looking for critique: is the free cap (10 results) too stingy to judge it?"

### E. AlternativeTo (free, evergreen)
Rules: verified email, "Suggest new application"; must be released/usable (we are);
long review queue; list what it replaces. Fit: strong — list as alternative to
Social Catfish, Spokeo, BeenVerified, waybacktweets.
Listing copy: one-liner above + "Free search; one-time packs from $9; public
archived posts only, no people-search verdicts or FCRA reports."

### F. SaaSHub (free, evergreen)
Rules: released product, own domain (subdomain of northforgelabs.dev — verify it
passes; free-hosting subdomains rejected, ours is a real domain), must list
competitors, domain-email verification raises priority (sales@… address helps).
Fit: good. Same listing copy; competitors: Social Catfish, Spokeo, BeenVerified.

### G. OSINT directories / awesome-lists (free, on-topic backlinks)
- OSINT Framework (osintframework.com): submit via GitHub repo lockfale/osint-framework;
  tool must be publicly available/free to use (free tier qualifies — state caps honestly).
- jivoi/awesome-osint + Ph055a/OSINT-Collection: PR, one factual line, read
  CONTRIBUTING; marketing language gets rejected.
  Line draft: "ArchiveCheck — search archived/deleted public posts across 14
  social networks by handle or URL (free tier; paid packs)."
- GitHub topics on our repo: osint, osint-tool, archive, deleted-posts (free, immediate).
- IntelTechniques: curated, selective — verify submission route before pitching; low odds.
- TraceLabs / OSINT community Discords & newsletters (e.g. OSINT Curious):
  participate first; tool shares usually in dedicated channels only.

### H. Other free launch boards (lower priority)
Peerlist Launchpad, Uneed (free queue), Launching Next, Crunchbase/G2 profiles.
Same assets as Product Hunt; batch after PH so launch days don't collide.

### I. BetaList — NOT free anymore
All submissions paid (refund if rejected), own domain required. Skip unless John
wants to spend; free channels above cover the same audience.

---

## 3. Suggested sequence

Week 0 (now): fix og:image + sitemap clean URLs; Search Console + Bing (John
clicks); GitHub topics; AlternativeTo + SaaSHub submissions (queues are long).
Week 1: Indie Hackers participation → post; r/indiehackers one promo post;
OSINT Framework + awesome-osint PRs.
Week 2: Product Hunt launch day (assets ready, account aged).
Week 3: Show HN (hand-written, weekday morning US time, free search must be fast
that day — bot check / rate limits watched).
Never: fake reviews, paid upvotes, astroturf comments, posting in dating-safety
subs as a "user". One ban in r/OSINT costs more than any launch spike gains.
