# SEO — John's exact steps (Search Console / Bing / Web Analytics)

Written 2026-12-11 after the live SEO audit. Everything code-side is
done (sitemap, robots, meta, JSON-LD, 404 — see below); these three
consoles need your accounts, so only you can click them. Total time
~10 minutes. Do them in this order — Bing imports from Google, so
Google first.

## 0. Before you start (one known gap, not your click)

`web/og.png` (1200×630 social-card image) exists locally but has
never been pushed — the GitHub push tool only takes UTF-8 text, so
the binary was excluded. Live today,
https://deletedproof.northforgelabs.dev/og.png returns **200
text/html** (the page fallback), so every og:/twitter: card image
is broken even though the meta tags are correct. It needs a browser
upload to GitHub `web/og.png` (or any binary-capable push), then a
merge/deploy. Verify after: that URL must return `image/png`.
`scripts/seo_check.py` now checks this explicitly and will stay red
on that one line until it lands.

## 1. Google Search Console (~5 min)

1. Go to https://search.google.com/search-console and sign in with
   the Google account you want to own this (clumsysmurf30@gmail.com
   is the one tied to Cloudflare).
2. Top-left property picker → **Add property**.
3. Choose **Domain** (left box), enter exactly:
   `northforgelabs.dev`
   (Domain, not URL-prefix: one property then covers apex +
   deletedproof + app./verify./osint./legal. subdomains, which all
   have their own branded titles/canonicals and are in the sitemap.)
4. Google shows a **TXT record** like
   `google-site-verification=<long string>`. Copy the whole value
   and send it to Hops — it gets added to Cloudflare DNS via the
   API (zone northforgelabs.dev), no dashboard digging for you.
   Do **not** click Verify until Hops confirms the record is added
   (DNS usually propagates in minutes; Google retries fine).
5. Click **Verify**. If it fails, wait 15–30 min and click again —
   do not delete/re-add the property (that changes the TXT value).
6. Left menu → **Sitemaps** → "Add a new sitemap" → enter exactly:
   `https://deletedproof.northforgelabs.dev/sitemap.xml`
   → Submit. Expect "Success" with 19 discovered URLs (15 apex
   pages/guides + 4 subdomain roots). "Couldn't fetch" right after
   verifying is normal — resubmit next day.
7. Left menu → **URL Inspection**: paste each of these, then
   **Request Indexing** (quota is ~10/day, so these six first):
   - `https://deletedproof.northforgelabs.dev/`
   - `https://deletedproof.northforgelabs.dev/pricing`
   - `https://deletedproof.northforgelabs.dev/guides/`
   - `https://verify.deletedproof.northforgelabs.dev/`
   - `https://osint.deletedproof.northforgelabs.dev/`
   - `https://legal.deletedproof.northforgelabs.dev/`
   ("URL is not on Google" before requesting is expected for a new
   site — that's the point of the request.)
8. Send Hops: "GSC verified" + the sitemap status line. Nothing
   else needed from you; queries/coverage get checked weekly
   (docs/seo-monitor.md).

Fallback if the Domain TXT stalls >24h: add a second **URL-prefix**
property for `https://deletedproof.northforgelabs.dev/` and pick
the **HTML tag** verification — send Hops the
`google-site-verification` meta value and it goes into
`web/index.html`. DNS is still preferred; this is only a fallback.

## 2. Bing Webmaster Tools (~2 min, after Google verifies)

Bing also feeds DuckDuckGo and Copilot answers, so this is worth
the two minutes.

1. Go to https://www.bing.com/webmasters and sign in (Microsoft
   account; "Sign in with Google" also works).
2. **Import from Google Search Console** → authorize → select the
   `northforgelabs.dev` property → Import. This carries the
   verification and sitemap over; no second TXT record.
3. Confirm under **Sitemaps** that
   `https://deletedproof.northforgelabs.dev/sitemap.xml` is listed;
   if the import didn't bring it, add it manually there.
4. Optional: **URL Submission** → submit the same six URLs as
   step 1.7 (Bing's quota is generous).
5. Send Hops: "Bing imported".

If import errors: Add site manually with
`https://deletedproof.northforgelabs.dev/`, choose **DNS TXT**
verification, send Hops the record value (same Cloudflare API
route as Google), then submit the sitemap.

## 3. Cloudflare Web Analytics (~2 min)

The API route was blocked (403 insufficient scope), so this is a
dashboard toggle:

1. https://dash.cloudflare.com → sign in (Google SSO) → select the
   account → **Workers & Pages** → **deletedproof**.
2. **Settings** (or the project's **Web Analytics** / Metrics tab —
   label varies) → **Web Analytics** → **Enable**.
   If it offers "automatic setup" for the Pages project, accept it:
   Cloudflare injects the beacon itself, no code/token to paste.
   (Our CSP already allows static.cloudflareinsights.com /
   cloudflareinsights.com, and web/analytics.js is token-gated —
   either path works; automatic is one click.)
3. Send Hops: "Web Analytics on". Hops then verifies the beacon
   loads on the live homepage and no CSP errors appear.

## What "done" looks like

- Search Console: Domain property verified, sitemap "Success",
  19 URLs discovered; impressions appear within ~1–2 weeks.
- Bing: site imported, sitemap listed.
- Web Analytics: pageviews visible in the Cloudflare dashboard
  within a day of real traffic.
- Hops runs `python3 scripts/seo_check.py
  https://deletedproof.northforgelabs.dev/ guides/ ...` after every
  deploy (docs/seo-monitor.md weekly routine); the only expected
  FAIL until the binary push is "og:image serves an image".

## Code-side state at writing (2026-12-11, local, needs push+merge)

Verified live by curl: apex + app./verify./osint./legal. all 200
with per-brand title/meta/canonical; robots.txt 200; sitemap.xml
200 and identical to local (15 URLs); http→https 301;
`.html`→clean-URL 308; guide trailing-slash 308; favicon.ico 200;
dashboard `noindex, nofollow`; JSON-LD parses on every page that
has it.

Fixed locally in this pass (push with the next batch):
- `web/404.html` added (noindex) — unknown paths were soft-404s
  (200 HTML), which is also why /og.png "worked".
- Favicon `<link>` + `theme-color` on every page (favicon.ico was
  live but never linked); `og:image:type`/`og:image:alt` added.
- `web/robots.txt`: `Disallow: /nav` (shared-nav fragment was
  indexable) and `Disallow: /api/`; /dashboard deliberately left
  crawlable so its noindex is seen.
- `web/sitemap.xml`: +4 branded subdomain roots (19 URLs total).
- `web/trust.html`: WebPage JSON-LD added (was the only indexable
  page without structured data).
- `web/research.html`: meta description 165→137 chars.
- `scripts/seo_check.py`: survives proxy-truncated chunked bodies
  (was reporting HTTP 0 on the healthy live site) and now checks
  og:image actually serves an image.
- `tests/test_seo.py`: static gates pinning all of the above.
