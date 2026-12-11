# Competitor free-search research (2026-12-11)

Method: public web search + page text only. No sign-ups, no payments, no
live searches submitted on competitor sites. Prices below are as reported
by reviewers/vendors in late 2026 and change often — treat as shape, not
exact current price. Companion: `docs/layout-plan-v2.md` (layout already
adopted some of this); this doc is the free-search *flow* detail.

## The category pattern (people-search: Social Catfish, Spokeo, BeenVerified, TruthFinder)

All four run the same funnel:

1. **Hero search box with type tabs.** Social Catfish: six tabs
   (Name / Email / Phone / Username / Address / Image), one input, country
   selector, big Start Search. Spokeo: Name / Email-or-Username / Phone /
   Address. BeenVerified: widest door (people, phone, email, address,
   username, vehicle, property, IP tiles). TruthFinder: name + city first,
   then narrowing questions (age, relatives, known locations).
2. **Terms/privacy interstitial before results.** Social Catfish pops a
   terms acceptance promising "the person you search is never told".
   TruthFinder asks for *your* name/email/ZIP mid-flow ("where should we
   send your report?") — lead capture before value.
3. **Theatrical loading.** Staged progress screens, category checklists
   ticking off ("searching court records… social profiles…"), TruthFinder
   famously adds alarm copy ("reports may contain distressing images").
   This is deliberate: sunk time makes the paywall convert. Reviewers
   consistently call it out as theatre.
4. **Teaser, not results.** Free layer answers only "does something
   exist?": Social Catfish "3 social media accounts found" with no
   platform/handle; Spokeo shows data *categories* present (addresses,
   phones, relatives, socials), maybe age range / partial city, everything
   else blurred; BeenVerified and TruthFinder have essentially no free
   layer — teaser then pay.
5. **Price arrives late.** Wikipedia/reviews note Social Catfish discloses
   cost only "after a lengthy, staged series of screens". Spokeo shows no
   consumer price on public pages at all; price appears at checkout.
6. **Cheap trial that renews.** Spokeo ~$0.95–$1 / 7 days → ~$20–30/mo.
   BeenVerified $1 / 7 days → $36.89/mo (100 reports/mo cap).
   Social Catfish ~$5.73–6.87 / 3–5 days → ~$27–29/mo, and image search
   is a *second* plan/trial/renewal. TruthFinder ~$28/mo, no real trial,
   exit-intent trial popups on the payment page. All auto-renew; billing
   complaints dominate their Trustpilot/BBB profiles (Social Catfish
   ~2.0/5, Spokeo ~2.5/5 in late-2026 reads).
7. **Trust copy.** "Verified Secure Connection" badge, "private and
   secure search", "trusted by 1M+ users", "billions of records",
   featured-on media logos (with non-endorsement disclaimer), FCRA
   disclaimer ("not a consumer reporting agency — not for hiring/tenant/
   credit decisions"), "person searched is never notified", opt-out pages.

## Archive-native tools (waybacktweets class, archive.today)

Different shape — and closer to us:

- **waybacktweets / deleted-tweet finders** (claromes' tool and the newer
  commercial clones): one input (username or post URL), free, no account.
  Real results free: count of saved posts, date range, most recent ~20
  posts with text, each marked Still on X / Not on X with snapshot link.
  Paid unlock = full archive, scan-all, download/export (e.g. $7.99
  7-day pass, one payment no renewal; $14.99/mo). Honest limits copy:
  "archives only hold what they captured", "if nobody saved it, there is
  no copy", acceptable-use line (own account / consent / public figures).
  Demo search with a known-rich account (@USGS) so first-run never
  dead-ends. Three-step "how it works" (index lookup → read copies →
  live check) in plain language.
- **archive.today**: two boxes only — save a page / search snapshots.
  Free, no account, no paid tier. URL-pattern power features
  (`archive.ph/newest/<url>`, wildcards, `insite:`). Trust is the weak
  point: anonymous operator, Wikipedia banned its links Feb 2026
  (CAPTCHA DDoS + altered captures). Lesson: provenance/trust is a
  feature in this category, not fine print.

## Where ArchiveCheck already stands

Already adopted (layout v2): search-type tabs (Handle / Post URL /
Keyword-Pro), trust strip ("Free search · No account needed · Packs
from $9 once · The person searched is never notified"), results tabs
with honest counts, locked stack with blurred skeleton and **no locked
URLs in DOM**, slim all-network preview with locked-count teaser,
loading skeleton + spinner, pricing teaser contrasting the renewing
$1 trial. Free tier is real results (10 captures, 2 networks), which
already beats every people-search competitor above.

## Adopt (ranked)

1. **Demo search that always lands.** waybacktweets clones lead with
   "Try it with @USGS" — a guaranteed-rich account. Our demo (jack, X)
   exists; make it one tap from empty state and from zero-results, so a
   first search that finds nothing still shows what a hit looks like.
   Zero-result copy should offer: check spelling, try All networks,
   try the demo. (John's pillowmintt zero-result is exactly this case.)
2. **Honest count + date-range header before the list.** "N captures ·
   2013–2026 · M deleted" up top, real numbers only. This is the
   archive-tool equivalent of the people-search teaser, except ours is
   true and free. Keep locked remainder as a count ("+N more"), never
   fake/blurred real URLs.
3. **Progress that reports real work, single status line.** Competitors
   fake staged progress; ours is genuinely slow (20–60s), so show real
   stages (networks checked x/14, captures found so far) in ONE status
   element. No duplicated status text (screenshot 2026-12-11 shows the
   same "Searching X / Twitter — pattern 1/2" twice), no Pause/Resume
   clutter on mobile — Stop only. Skeleton rows only until first real
   rows stream in.
4. **Price early, contrast the trial trap.** Competitors hide price
   until checkout and renew a $1 trial at ~$29/mo; that's their #1
   complaint source. Keep price on the search page ("Packs from $9
   once — no $1 trial that renews"), show pass/sub prices before
   checkout, and state renewal terms in one line wherever a sub is sold.
5. **Trust strip + limits in plain words.** Keep: never-notified,
   no-account free search, public archived posts only, found ≠ guilty /
   not found ≠ not real, FCRA line. Add archive.today's lesson:
   provenance ("every result links to the archived snapshot") as a
   selling point. No invented user counts, no "billions of records",
   no featured-on logos we don't have.

## Avoid

- Blurred fake teaser rows / invented counts ("3 accounts found" with
  nothing behind it). Our locked stack must stay a skeleton + real count.
- Theatrical loading, alarm copy, countdown timers, exit-intent offers.
- Email/lead capture before showing free results.
- Price disclosure after staged screens; separate plans per search type
  (Social Catfish's two-trial trap).
- Auto-renewing cheap trial as the main gate — we have passes + one-time
  packs; keep the $0.50/$1/$5 passes non-renewing and say so.
- Username-search claims we can't back ("hundreds of sites") — we check
  14 networks; say 14.

## Sources (read 2026-12-11)

- https://facecheck.id/Face-Search-social-catfish
- https://cheaterbusting.com/is-social-catfish-free
- https://socialcatfish.com/scamfish/how-to-verify-dating-profiles-with-social-catfish/
- https://com.lullar.com/en/guide/spokeo-free-trial-2026
- https://com.lullar.com/en/guide/spokeo-vs-social-catfish-2026
- https://revealer.us/blog/spokeo-vs-beenverified-vs-truthfinder
- https://scoredapps.com/apps/beenverified-people-search/
- https://www.techradar.com/reviews/truthfinder
- https://privacysavvy.com/security/safe-browsing/is-truthfinder-legit/
- https://seedeletedposts.com/
- https://deletedtweets.tools/how-to-see-deleted-tweets
- https://osintblogs.com/posts/archive-today-for-osint-saving-and-finding-page-snapshots
- https://startupstash.com/tools/archive-today/
