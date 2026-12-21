// Cloudflare Pages Function middleware — server-side brand injection.
//
// WHY: per-subdomain branding used to be applied by web/branding.js at
// load time, so the static HTML always said "wayback-social" (later the
// apex brand) and a no-JS crawler saw the wrong title/meta on every
// subdomain. This middleware rewrites the SERVED HTML with
// HTMLRewriter, per request hostname, before it reaches the visitor:
// <title>, meta description, og:title / og:description / og:site_name,
// twitter:title / twitter:description, JSON-LD name + description, and
// on the search page also the h1 wordmark, .sub tagline and footer.
// Canonical + og:url are only rewritten on production hosts
// (archivecheck.northforgelabs.dev), exactly like branding.js does client-side.
//
// Brand data comes from the D1 site_brands registry when a valid
// row exists (functions/_lib/brand-registry.js, migration 0013),
// falling back to functions/_lib/brands.js, generated from
// web/brands.json (scripts/sync_brands.py) — the same file that
// generates web/branding.js, so client and server can never drift.
// Any registry failure (no DB binding, missing table/row, invalid
// row, slow read) serves the static brand: branding cannot break
// because D1 is down.
// Unknown hosts, localhost and *.pages.dev fall back to the apex
// ArchiveCheck brand (getBrand). Non-HTML responses, non-GET requests,
// non-200 responses and any path other than / /index.html
// /dashboard[.html] /pricing[.html] /research[.html] /trust[.html]
// /guides[/...] /404[.html] pass through untouched. Clean URLs
// (/dashboard, /pricing, /research, /trust) are in the set too: Pages
// 308-redirects the .html URL to the clean one, so a rule that only
// listed the .html form never fired on the URL visitors actually get
// (the dashboard title failed live on every subdomain until this was
// fixed, 2026-11-27). Guides are directory indexes, so /guides,
// /guides/, /guides/<slug>/ and the /index.html forms all match.
//
// Page titles: the index page gets the brand's seoTitle, the
// dashboard its dashboardTitle, and the pricing / research pages get
// "<Page> — <Brand>". The index + dashboard pages also get the
// brand's meta description, og/twitter tags and JSON-LD name +
// description, and the index page gets the wordmark/tagline/footer.
// The pricing / research pages keep their OWN meta description,
// og:description and JSON-LD (they describe the page, not the
// brand), and their canonical + og:url are NEVER rewritten to the
// brand's root canonical — that would tell crawlers the pricing
// page IS the homepage. Only the index page's canonical is the
// brand root; the dashboard keeps its own canonical handling as
// before (rewritten on production hosts, like the index page).
//
// Trust / guides / 404 follow the pricing pattern, with the title
// taken from the page itself: a trailing " — ArchiveCheck" (or the
// guides index's leading "ArchiveCheck guides — ") becomes the
// request brand, and og/twitter titles get the same swap so they
// always match <title>; og:site_name is the brand as everywhere.
// Everything else on those pages is deliberately left alone: the
// meta/og/twitter descriptions and the JSON-LD describe the PAGE
// (Article/WebPage, not the brand — rewriting them to the brand's
// metaDescription would clobber the page's own SEO copy), and the
// canonical + og:url stay on the apex host exactly like pricing /
// research, so the copies served on every subdomain consolidate to
// the one indexed URL in the sitemap instead of competing as
// per-brand duplicates. A title that does not follow the pattern
// is left untouched — e.g. "ArchiveCheck vs Social Catfish", where
// ArchiveCheck is the product being compared, not a brand suffix,
// so swapping in the subdomain brand would misstate the page.
// Real 404 responses are branded as well (title swap only).
//
// The static files carry the apex brand as their fallback, so the page
// is correctly branded even where this middleware does not run
// (localhost dev servers, file://). web/branding.js remains as the
// client-side fallback for the accent colour, default preset and
// body[data-brand] — the middleware does not touch those.
import { loadBrand } from "./_lib/brand-registry.js";

const HTML_PATHS = new Set([
  "/", "/index.html", "/dashboard.html", "/dashboard",
  "/pricing.html", "/pricing", "/research.html", "/research",
  "/trust.html", "/trust", "/404.html", "/404",
  "/sample.html", "/sample",
  "/terms.html", "/terms", "/privacy.html", "/privacy",
  "/guides", "/guides/", "/guides/index.html",
]);
const PAGE_TITLES = {
  "/pricing.html": "Pricing",
  "/pricing": "Pricing",
  "/research.html": "Research tools",
  "/research": "Research tools",
};

/** Branded paths: the exact set above plus every guide page under
 *  /guides/ (slug, trailing-slash and /index.html forms). The
 *  trailing slash in the prefix keeps /guidesx and /guides-foo out. */
function isHtmlPath(pathname) {
  return HTML_PATHS.has(pathname) || pathname.startsWith("/guides/");
}

/** element(el) { el.setAttribute(name, value); } — meta/link tags. */
class SetAttr {
  constructor(name, value) {
    this.name = name;
    this.value = value;
  }
  element(el) {
    el.setAttribute(this.name, this.value);
  }
}

/** element(el) { el.setInnerContent(value); } — title / h1 / .sub / footer.
 *  `html: true` only for the h1 wordmark (it contains a <span>). */
class SetText {
  constructor(value, html = false) {
    this.value = value;
    this.html = html;
  }
  element(el) {
    el.setInnerContent(this.value, { html: this.html });
  }
}

/** Trust / guides / 404 titles: swap the static apex brand in the
 *  page's own title for the request brand — trailing
 *  " — ArchiveCheck", or the guides index's leading
 *  "ArchiveCheck guides — ". Any other title (comparison guides
 *  where ArchiveCheck is the subject) is returned unchanged. */
const APEX_NAME = "ArchiveCheck";
function brandTitle(value, brand) {
  if (value.endsWith(` — ${APEX_NAME}`)) {
    return value.slice(0, -APEX_NAME.length) + brand.name;
  }
  if (value.startsWith(`${APEX_NAME} guides — `)) {
    return brand.name + value.slice(APEX_NAME.length);
  }
  return value;
}

/** <title> variant of brandTitle: buffer the existing text (same
 *  pattern as JsonLd below), write the swapped title back before
 *  the end tag. `html: true` preserves entities already in the
 *  static title ("Trust &amp; safety") exactly as written. */
class BrandTitleText {
  constructor(brand) {
    this.brand = brand;
    // Not `this.text` — that would shadow the text() handler below.
    this.buffer = "";
  }
  element(el) {
    el.onEndTag((tag) => {
      tag.before(brandTitle(this.buffer, this.brand), { html: true });
    });
  }
  text(t) {
    this.buffer += t.text;
    t.remove();
  }
}

/** og:title / twitter:title variant: transform the existing content
 *  attribute so it always matches the swapped <title>. Entities are
 *  decoded first (single pass) so setAttribute re-escapes exactly
 *  once whether getAttribute returned the raw or decoded value. */
const ENTITIES = {
  "&amp;": "&", "&quot;": '"', "&apos;": "'", "&#39;": "'",
  "&lt;": "<", "&gt;": ">",
};
class BrandTitleAttr {
  constructor(brand) {
    this.brand = brand;
  }
  element(el) {
    const value = el.getAttribute("content");
    if (value == null) return;
    const decoded = value.replace(
      /&(?:amp|quot|apos|lt|gt|#39);/g,
      (entity) => ENTITIES[entity],
    );
    el.setAttribute("content", brandTitle(decoded, this.brand));
  }
}

/** JSON-LD: read the existing script text, keep every field it has
 *  (offers, applicationCategory, ...), replace name + description
 *  with the brand's, and write it back before the end tag. If the
 *  existing JSON will not parse, the script is left untouched. */
class JsonLd {
  constructor(brand) {
    this.brand = brand;
    this.json = "";
  }
  element(el) {
    el.onEndTag((tag) => {
      let data = null;
      try {
        data = JSON.parse(this.json);
      } catch (e) {
        return; // unparsable — leave the script alone
      }
      if (!data || typeof data !== "object") return;
      data.name = this.brand.jsonLdName;
      data.description = this.brand.metaDescription;
      tag.before(JSON.stringify(data), { html: true });
    });
  }
  text(t) {
    this.json += t.text;
    t.remove();
  }
}

const PRODUCTION_HOSTS = new Set([
  "archivecheck.northforgelabs.dev",
  "deletedproof.northforgelabs.dev",
  "handlehistory.northforgelabs.dev",
  "posttrace.northforgelabs.dev",
  "pastproof.northforgelabs.dev",
]);
// Legacy brand hosts -> subdomain-matches-brand hosts (2026-12-17).
const LEGACY_HOST_REDIRECTS = {
  "app.deletedproof.northforgelabs.dev": "deletedproof.northforgelabs.dev",
  "verify.deletedproof.northforgelabs.dev": "handlehistory.northforgelabs.dev",
  "osint.deletedproof.northforgelabs.dev": "posttrace.northforgelabs.dev",
  "legal.deletedproof.northforgelabs.dev": "pastproof.northforgelabs.dev",
};
function isProductionHost(hostname) {
  return PRODUCTION_HOSTS.has(hostname) ||
    hostname in LEGACY_HOST_REDIRECTS;
}

export async function onRequest(context) {
  const reqUrl = new URL(context.request.url);
  // Production Pages alias: Clerk prod is bound to the canonical
  // domain, so sign-in cannot load on deletedproof.pages.dev
  // (John screenshot 2026-12-14: "Sign-in couldn't load", dead
  // button). Redirect page loads to canonical, preserving path
  // + query. Preview hosts (develop.*.pages.dev, dev Clerk) and
  // /api/* are untouched.
  if (reqUrl.hostname === "deletedproof.pages.dev" &&
      (context.request.method === "GET" || context.request.method === "HEAD") &&
      !reqUrl.pathname.startsWith("/api/")) {
    reqUrl.hostname = "archivecheck.northforgelabs.dev";
    reqUrl.protocol = "https:"; reqUrl.port = "";
    reqUrl.username = ""; reqUrl.password = "";
    return Response.redirect(reqUrl.toString(), 301);
  }
  const legacyTarget = LEGACY_HOST_REDIRECTS[reqUrl.hostname];
  if (legacyTarget &&
      (context.request.method === "GET" || context.request.method === "HEAD")) {
    reqUrl.hostname = legacyTarget;
    reqUrl.protocol = "https:"; reqUrl.port = "";
    reqUrl.username = ""; reqUrl.password = "";
    return Response.redirect(reqUrl.toString(), 301);
  }
  const response = await context.next();
  const url = new URL(context.request.url);
  if (context.request.method !== "GET") return response;
  // Real 404s (unknown URL) get branded too — apex title on a
  // subdomain 404 was the stale-copy bug. Other statuses pass.
  const is404 = response.status === 404;
  if (response.status !== 200 && !is404) return response;
  if (!is404 && !isHtmlPath(url.pathname)) return response;
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html")) return response;

  const brand = await loadBrand(context.env, url.hostname, url.search);
  const isIndex = url.pathname === "/" || url.pathname === "/index.html";
  const isDashboard = url.pathname === "/dashboard.html" || url.pathname === "/dashboard";
  const pageTitle = PAGE_TITLES[url.pathname];
  // Dashboard keeps its own title ("Dashboard — <Brand>") and its own
  // page copy; only the index page gets the wordmark/tagline/footer.
  // Pricing / research keep their own page copy too — only their
  // title (and the og/twitter titles, which must match it) is
  // brand-suffixed. Trust / guides / 404 (no PAGE_TITLES entry) keep
  // their own title text with the apex brand swapped for the
  // request brand (brandTitle); title stays null for them.
  const title = isIndex
    ? brand.seoTitle
    : isDashboard
      ? brand.dashboardTitle
      : pageTitle
        ? `${pageTitle} — ${brand.name}`
        : null;

  const rewriter = new HTMLRewriter()
    .on("title", title ? new SetText(title) : new BrandTitleText(brand))
    .on('meta[property="og:site_name"]', new SetAttr("content", brand.name))
    .on('link[rel="icon"][type="image/svg+xml"]', new SetAttr("href", brand.favicon))
    .on('link[data-icon="ico"]', new SetAttr("href", brand.faviconIco))
    .on('link[rel="apple-touch-icon"]', new SetAttr("href", brand.appleTouchIcon))
    .on('link[rel="manifest"]', new SetAttr("href", brand.manifest))
    .on('meta[name="application-name"]', new SetAttr("content", brand.name))
    .on('meta[name="apple-mobile-web-app-title"]', new SetAttr("content", brand.name))
    .on('meta[property="og:image"]', new SetAttr("content", brand.ogImage))
    .on('meta[name="twitter:image"]', new SetAttr("content", brand.ogImage))
    .on('meta[property="og:image:alt"]',
      new SetAttr("content", `${brand.name} — ${brand.tagline}`))
    .on('meta[name="theme-color"]', new SetAttr("content", brand.theme.bg));
  if (isIndex || isDashboard) {
    rewriter
      .on('meta[name="description"]', new SetAttr("content", brand.metaDescription))
      .on('meta[property="og:title"]', new SetAttr("content", brand.seoTitle))
      .on('meta[property="og:description"]', new SetAttr("content", brand.metaDescription))
      .on('meta[name="twitter:title"]', new SetAttr("content", brand.seoTitle))
      .on('meta[name="twitter:description"]', new SetAttr("content", brand.metaDescription))
      .on('script[type="application/ld+json"]', new JsonLd(brand));
  } else if (title) {
    // Pricing / research: the og/twitter titles match the page title
    // (not the brand's seoTitle), and the page's own description,
    // canonical and JSON-LD are left exactly as written.
    rewriter
      .on('meta[property="og:title"]', new SetAttr("content", title))
      .on('meta[name="twitter:title"]', new SetAttr("content", title));
  } else {
    // Trust / guides / 404: the og/twitter titles get the same
    // brand swap as <title>; the page's own description, canonical,
    // og:url and JSON-LD are left exactly as written (see header).
    rewriter
      .on('meta[property="og:title"]', new BrandTitleAttr(brand))
      .on('meta[name="twitter:title"]', new BrandTitleAttr(brand));
  }
  if (isProductionHost(url.hostname) && (isIndex || isDashboard)) {
    rewriter
      .on('link[rel="canonical"]', new SetAttr("href", brand.canonical))
      .on('meta[property="og:url"]', new SetAttr("content", brand.canonical));
  }
  // Footer brand line on every branded page (span only, so the
  // operator + Terms/Privacy links survive); index also gets the
  // wordmark/tagline. Legacy pages without the span keep the old
  // whole-footer swap on the index only. The structured footer
  // (2026-12-21) wordmark/tagline column swaps on every page too,
  // matching branding.js, so no apex brand flashes on subdomains.
  rewriter
    .on("[data-brand-footer]", new SetText(brand.footer))
    .on("[data-brand-footer-wordmark]", new SetText(brand.wordmarkHtml, true))
    .on("[data-brand-footer-tagline]", new SetText(brand.tagline));
  if (isIndex) {
    rewriter
      .on("h1", new SetText(brand.hero))
      .on(".sub", new SetText(brand.tagline));
  }
  return rewriter.transform(response);
}
