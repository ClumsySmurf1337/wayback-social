/* Node test for functions/_middleware.js — no dependencies, no browser.
 *
 * Run:  node functions/middleware.test.mjs
 * Exit 0 = every hostname rewrites the served HTML to the right brand.
 *
 * The Workers HTMLRewriter global does not exist in Node, so the test
 * installs the test-only shim (functions/htmlrewriter-shim.mjs) first
 * and then imports the real middleware. The middleware is driven
 * against the REAL web/index.html and web/dashboard.html read from
 * disk, so a static-copy regression fails here too.
 *
 * Coverage:
 *   1. resolveBrand/getBrand in functions/_lib/brands.js agree with
 *      web/branding.js on the same host matrix (guards the duplicated
 *      resolver — both are generated/tested from web/brands.json).
 *   2. For every host x {/, /dashboard.html}: title, meta description,
 *      og/twitter tags, JSON-LD name/description (+ offers preserved),
 *      h1/wordmark/tagline/footer on the index page, canonical + og:url
 *      on production hosts only, unchanged on test/unknown/localhost.
 *      For /pricing.html + /research.html: the title is "<Page> —
 *      <Brand>" and og/twitter titles match it, while the page's own
 *      meta description, canonical, og:url and h1 are untouched
 *      (rewriting the pricing canonical to the brand root would tell
 *      crawlers the pricing page IS the homepage). Same untouched
 *      set for /trust, /guides, /guides/* and /404, whose titles
 *      keep the page's own text with the apex brand swapped for the
 *      request brand ("Trust & safety — <Brand>", "<Brand> guides —
 *      ..."); a comparison title ("ArchiveCheck vs ...") is NOT
 *      swapped. Every guide on disk is exercised, so a new guide
 *      whose title breaks the pattern fails here instead of
 *      silently serving the apex brand on subdomains.
 *   3. Passthrough: non-HTML paths, non-HTML content-type, non-GET,
 *      non-200 responses are returned byte-identical.
 *   4. The static files themselves carry the apex brand (no
 *      "wayback-social" in any <title>).
 *
 * The same rewrite is also covered over real HTTP by
 * tests/e2e/test_ssr_branding.py (scripts/dev-server.mjs runs the
 * middleware). Live-deploy verification is in docs/ssr-branding.md.
 */
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { HTMLRewriter } from "./htmlrewriter-shim.mjs";

globalThis.HTMLRewriter = HTMLRewriter;

const { onRequest } = await import("./_middleware.js");
const serverBrands = await import("./_lib/brands.js");
// branding.js is CommonJS (module.exports) — ESM import sees it as default.
const clientBrands = (await import("../web/branding.js")).default;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const INDEX_HTML = await readFile(join(ROOT, "web", "index.html"), "utf-8");
const DASHBOARD_HTML = await readFile(
  join(ROOT, "web", "dashboard.html"),
  "utf-8",
);
const PRICING_HTML = await readFile(join(ROOT, "web", "pricing.html"), "utf-8");
const RESEARCH_HTML = await readFile(join(ROOT, "web", "research.html"), "utf-8");
const TRUST_HTML = await readFile(join(ROOT, "web", "trust.html"), "utf-8");
const NOT_FOUND_HTML = await readFile(join(ROOT, "web", "404.html"), "utf-8");
const GUIDES_HTML = await readFile(join(ROOT, "web", "guides", "index.html"), "utf-8");
const GUIDE_HTML = await readFile(
  join(ROOT, "web", "guides", "find-deleted-tweets", "index.html"),
  "utf-8",
);
const VS_GUIDE_HTML = await readFile(
  join(ROOT, "web", "guides", "archivecheck-vs-social-catfish", "index.html"),
  "utf-8",
);
// Every guide slug on disk, for the all-guides sweep below.
const GUIDE_SLUGS = (
  await readdir(join(ROOT, "web", "guides"), { withFileTypes: true })
)
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

let passed = 0;
let failed = 0;
const failures = [];
function check(label, actual, expected) {
  const ok = actual === expected;
  if (ok) {
    passed += 1;
  } else {
    failed += 1;
    failures.push(
      `${label} -> ${JSON.stringify(actual)} (expected ${JSON.stringify(expected)})`,
    );
  }
}

// Same host matrix as web/branding.test.js — the two resolvers must agree.
// Production host (live, canonical option b 2026-11-27).
const HOSTS = [
  ["archivecheck.northforgelabs.dev", "apex", "ArchiveCheck"],
  ["deletedproof.northforgelabs.dev", "app", "DeletedProof"],
  ["handlehistory.northforgelabs.dev", "verify", "HandleHistory"],
  ["posttrace.northforgelabs.dev", "osint", "PostTrace"],
  ["pastproof.northforgelabs.dev", "legal", "PastProof"],
  ["app.deletedproof.northforgelabs.dev", "app", "DeletedProof"],
  ["verify.deletedproof.northforgelabs.dev", "verify", "HandleHistory"],
  ["osint.deletedproof.northforgelabs.dev", "osint", "PostTrace"],
  ["legal.deletedproof.northforgelabs.dev", "legal", "PastProof"],
  ["www.archivecheck.northforgelabs.dev", "apex", "ArchiveCheck"],
  ["localhost", "apex", "ArchiveCheck"],
  ["127.0.0.1", "apex", "ArchiveCheck"],
  ["localhost:8000", "apex", "ArchiveCheck"],
  ["deletedproof.pages.dev", "apex", "ArchiveCheck"],
  ["wayback-social.pages.dev", "apex", "ArchiveCheck"],
  ["unknown.example.com", "apex", "ArchiveCheck"],
  ["APP.DELETEDPROOF.NORTHFORGELABS.DEV", "app", "DeletedProof"],
  ["verify.deletedproof.northforgelabs.dev:443", "verify", "HandleHistory"],
];

for (const [host, key, name] of HOSTS) {
  check(`server resolveBrand(${host})`, serverBrands.resolveBrand(host), key);
  check(`server getBrand(${host}).name`, serverBrands.getBrand(host).name, name);
  check(
    `resolvers agree on ${host}`,
    serverBrands.resolveBrand(host),
    clientBrands.resolveBrand(host),
  );
  check(
    `brand data agrees on ${host}`,
    JSON.stringify(serverBrands.getBrand(host)),
    JSON.stringify(clientBrands.getBrand(host)),
  );
}

// --- served-HTML helpers (same regexes scripts/seo_check.py uses) ---
function metaContent(html, key) {
  // Attribute-order independent: scan <meta ...> tags for name/property == key.
  // Values use double quotes in our HTML and may contain apostrophes,
  // so capture to the SAME quote character that opened the value.
  const tags = html.match(/<meta[^>]*>/gi) || [];
  for (const tag of tags) {
    const name = tag.match(/(?:name|property)=(["'])(.*?)\1/i);
    const content = tag.match(/content=(["'])(.*?)\1/i);
    if (name && content && name[2] === key) return unescapeAttr(content[2]);
  }
  return null;
}

function unescapeAttr(v) {
  // Attribute values are serialised with & escaped (&amp;) — decode
  // back before comparing, like a browser (and seo_check.py) would.
  return v
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}
function titleOf(html) {
  const m = html.match(/<title[^>]*>(.*?)<\/title>/is);
  return m ? m[1] : null;
}
function jsonLd(html) {
  const m = html.match(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>(.*?)<\/script>/is,
  );
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return "UNPARSABLE";
  }
}
function h1Of(html) {
  const m = html.match(/<h1[^>]*>(.*?)<\/h1>/is);
  return m ? m[1] : null;
}
function subOf(html) {
  const m = html.match(/<p[^>]+class="[^"]*\bsub\b[^"]*"[^>]*>(.*?)<\/p>/is); // class list, e.g. "sub auth-out"
  return m ? m[1] : null;
}
function footerOf(html) {
  const m = html.match(/<footer[^>]*>(.*?)<\/footer>/is);
  return m ? m[1] : null;
}
function canonicalOf(html) {
  const m = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']*)["']/i);
  return m ? m[1] : null;
}

async function served(host, path, html, extra = {}) {
  const request = new Request(`https://${host}${path}`, {
    method: extra.method || "GET",
  });
  const ctx = {
    request,
    next: async () =>
      new Response(html, {
        status: extra.status || 200,
        headers: { "content-type": extra.contentType || "text/html; charset=utf-8" },
      }),
  };
  const res = await onRequest(ctx);
  return { status: res.status, text: await res.text(), location: res.headers.get("location") };
}

const STATIC_CANONICAL_INDEX = canonicalOf(INDEX_HTML);
const STATIC_CANONICAL_DASH = canonicalOf(DASHBOARD_HTML);
const STATIC_OG_URL = metaContent(INDEX_HTML, "og:url");

for (const [host, key] of HOSTS) {
  if (host === "deletedproof.pages.dev" || host.toLowerCase().includes(".deletedproof.northforgelabs.dev")) continue; // 301 alias/legacy, tested below
  const brand = serverBrands.BRANDS[key];
  // URL parsing strips the default port and lowercases, exactly like
  // the middleware's `new URL(request.url).hostname` does — so the
  // production check must use the NORMALISED host, not the raw string.
  const normHost = host.toLowerCase().replace(/:\d+$/, "");
  const production = ["archivecheck","deletedproof","handlehistory","posttrace","pastproof"].some((s) => normHost === `${s}.northforgelabs.dev`);
  // Index page.
  const index = await served(host, "/", INDEX_HTML);
  check(`${host} / status`, index.status, 200);
  check(`${host} / title`, titleOf(index.text), brand.seoTitle);
  check(`${host} / meta description`, metaContent(index.text, "description"), brand.metaDescription);
  check(`${host} / og:title`, metaContent(index.text, "og:title"), brand.seoTitle);
  check(`${host} / og:description`, metaContent(index.text, "og:description"), brand.metaDescription);
  check(`${host} / og:site_name`, metaContent(index.text, "og:site_name"), brand.name);
  check(`${host} / twitter:title`, metaContent(index.text, "twitter:title"), brand.seoTitle);
  check(`${host} / twitter:description`, metaContent(index.text, "twitter:description"), brand.metaDescription);
  const ld = jsonLd(index.text);
  check(`${host} / JSON-LD parses`, typeof ld === "object" && ld !== null, true);
  if (typeof ld === "object" && ld !== null) {
    check(`${host} / JSON-LD name`, ld.name, brand.jsonLdName);
    check(`${host} / JSON-LD description`, ld.description, brand.metaDescription);
    check(`${host} / JSON-LD offers kept`, Array.isArray(ld.offers) && ld.offers.length >= 4, true);
  }
  check(`${host} / h1 hero`, h1Of(index.text), brand.hero);
  check(`${host} / .sub tagline`, subOf(index.text), brand.tagline);
  check(`${host} / footer brand line`, (footerOf(index.text)||"").includes(brand.footer), true);
  check(`${host} / footer operator+legal`, (footerOf(index.text)||"").includes("Operated by Northforge Labs LLC") && (footerOf(index.text)||"").includes("/terms.html") && (footerOf(index.text)||"").includes("/privacy.html"), true);
  if (production) {
    check(`${host} / canonical (production)`, canonicalOf(index.text), brand.canonical);
    check(`${host} / og:url (production)`, metaContent(index.text, "og:url"), brand.canonical);
  } else {
    check(`${host} / canonical untouched`, canonicalOf(index.text), STATIC_CANONICAL_INDEX);
    check(`${host} / og:url untouched`, metaContent(index.text, "og:url"), STATIC_OG_URL);
  }
  // Dashboard page.
  const dash = await served(host, "/dashboard.html", DASHBOARD_HTML);
  check(`${host} /dashboard.html title`, titleOf(dash.text), brand.dashboardTitle);
  check(
    `${host} /dashboard.html meta description`,
    metaContent(dash.text, "description"),
    brand.metaDescription,
  );
  check(`${host} /dashboard.html h1 untouched`, h1Of(dash.text), h1Of(DASHBOARD_HTML));
  if (production) {
    check(`${host} /dashboard.html canonical (production)`, canonicalOf(dash.text), brand.canonical);
  } else {
    check(`${host} /dashboard.html canonical untouched`, canonicalOf(dash.text), STATIC_CANONICAL_DASH);
  }
  // Clean URL: Pages 308-redirects /dashboard.html -> /dashboard, so
  // the served path is the clean one — the title rewrite must fire
  // there too (this failed live on every subdomain until the
  // clean URLs were added to HTML_PATHS, 2026-11-27).
  const dashClean = await served(host, "/dashboard", DASHBOARD_HTML);
  check(`${host} /dashboard title`, titleOf(dashClean.text), brand.dashboardTitle);
  check(`${host} /dashboard meta description`, metaContent(dashClean.text, "description"), brand.metaDescription);
  // Pricing + research pages: per-page title, own copy untouched.
  for (const [pagePath, pageHtml, pageTitle] of [
    ["/pricing.html", PRICING_HTML, "Pricing"],
    ["/pricing", PRICING_HTML, "Pricing"],
    ["/research.html", RESEARCH_HTML, "Research tools"],
    ["/research", RESEARCH_HTML, "Research tools"],
  ]) {
    const page = await served(host, pagePath, pageHtml);
    const wantTitle = `${pageTitle} — ${brand.name}`;
    check(`${host} ${pagePath} title`, titleOf(page.text), wantTitle);
    check(`${host} ${pagePath} og:title`, metaContent(page.text, "og:title"), wantTitle);
    check(`${host} ${pagePath} twitter:title`, metaContent(page.text, "twitter:title"), wantTitle);
    check(`${host} ${pagePath} og:site_name`, metaContent(page.text, "og:site_name"), brand.name);
    check(`${host} ${pagePath} meta description untouched`,
      metaContent(page.text, "description"), metaContent(pageHtml, "description"));
    check(`${host} ${pagePath} h1 untouched`, h1Of(page.text), h1Of(pageHtml));
    check(`${host} ${pagePath} canonical untouched`, canonicalOf(page.text), canonicalOf(pageHtml));
    check(`${host} ${pagePath} og:url untouched`,
      metaContent(page.text, "og:url"), metaContent(pageHtml, "og:url"));
  }
  // Trust / guides / 404: the page's own title with the apex brand
  // swapped for the request brand; og/twitter titles match it and
  // og:site_name is the brand, while the page's own meta
  // description, canonical, og:url, JSON-LD and h1 are untouched
  // (canonical stays on the apex host, like pricing/research, so
  // subdomain copies consolidate to the one indexed URL).
  for (const [pagePath, pageHtml, wantTitle] of [
    ["/trust", TRUST_HTML, `Trust & safety — ${brand.name}`],
    ["/trust.html", TRUST_HTML, `Trust & safety — ${brand.name}`],
    ["/guides", GUIDES_HTML, `${brand.name} guides — deleted posts, catfish, evidence`],
    ["/guides/", GUIDES_HTML, `${brand.name} guides — deleted posts, catfish, evidence`],
    ["/guides/index.html", GUIDES_HTML, `${brand.name} guides — deleted posts, catfish, evidence`],
    ["/guides/find-deleted-tweets", GUIDE_HTML, `How to find deleted tweets — ${brand.name}`],
    ["/guides/find-deleted-tweets/", GUIDE_HTML, `How to find deleted tweets — ${brand.name}`],
    ["/guides/find-deleted-tweets/index.html", GUIDE_HTML, `How to find deleted tweets — ${brand.name}`],
    // Comparison guide: ArchiveCheck is the subject, not a suffix —
    // the title must NOT be swapped to the subdomain brand.
    ["/guides/archivecheck-vs-social-catfish/", VS_GUIDE_HTML, titleOf(VS_GUIDE_HTML)],
    ["/404", NOT_FOUND_HTML, `Page not found — ${brand.name}`],
    ["/404.html", NOT_FOUND_HTML, `Page not found — ${brand.name}`],
  ]) {
    const page = await served(host, pagePath, pageHtml);
    check(`${host} ${pagePath} title`, unescapeAttr(titleOf(page.text)), wantTitle);
    check(`${host} ${pagePath} og:title`, metaContent(page.text, "og:title"), metaContent(pageHtml, "og:title") === null ? null : wantTitle);
    check(`${host} ${pagePath} twitter:title`, metaContent(page.text, "twitter:title"), metaContent(pageHtml, "twitter:title") === null ? null : wantTitle);
    check(`${host} ${pagePath} og:site_name`, metaContent(page.text, "og:site_name"), metaContent(pageHtml, "og:site_name") === null ? null : brand.name);
    check(`${host} ${pagePath} meta description untouched`,
      metaContent(page.text, "description"), metaContent(pageHtml, "description"));
    check(`${host} ${pagePath} og:description untouched`,
      metaContent(page.text, "og:description"), metaContent(pageHtml, "og:description"));
    check(`${host} ${pagePath} h1 untouched`, h1Of(page.text), h1Of(pageHtml));
    check(`${host} ${pagePath} canonical untouched`, canonicalOf(page.text), canonicalOf(pageHtml));
    check(`${host} ${pagePath} og:url untouched`,
      metaContent(page.text, "og:url"), metaContent(pageHtml, "og:url"));
    check(`${host} ${pagePath} JSON-LD untouched`,
      JSON.stringify(jsonLd(page.text)), JSON.stringify(jsonLd(pageHtml)));
  }
}

// --- every guide on disk: title follows the swap pattern ---
// On a non-apex host each guide title is either brand-suffixed or
// an untouched comparison title; on the apex host every title is
// byte-identical to the static file. A new guide whose title
// matches neither pattern fails the pattern check instead of
// silently serving the apex brand on every subdomain.
check("guides found on disk", GUIDE_SLUGS.length >= 1, true);
for (const slug of GUIDE_SLUGS) {
  const guideHtml = await readFile(
    join(ROOT, "web", "guides", slug, "index.html"),
    "utf-8",
  );
  const staticTitle = unescapeAttr(titleOf(guideHtml));
  const verify = await served(
    "handlehistory.northforgelabs.dev",
    `/guides/${slug}/`,
    guideHtml,
  );
  const verifyTitle = unescapeAttr(titleOf(verify.text));
  check(`guide ${slug} title pattern recognised`,
    staticTitle.endsWith(" — ArchiveCheck") || staticTitle.startsWith("ArchiveCheck vs "),
    true);
  const expected = staticTitle.endsWith(" — ArchiveCheck")
    ? staticTitle.slice(0, -"ArchiveCheck".length) + "HandleHistory"
    : staticTitle;
  check(`guide ${slug} title on verify host`, verifyTitle, expected);
  check(`guide ${slug} og:title matches title`,
    metaContent(verify.text, "og:title"), verifyTitle);
  check(`guide ${slug} canonical untouched`,
    canonicalOf(verify.text), canonicalOf(guideHtml));
  const apex = await served("archivecheck.northforgelabs.dev", `/guides/${slug}/`, guideHtml);
  check(`guide ${slug} title on apex host unchanged`, titleOf(apex.text), titleOf(guideHtml));
}

// --- passthrough: nothing else is rewritten ---
const js = await served("handlehistory.northforgelabs.dev", "/licence.js", "const x = 1;", {
  contentType: "text/javascript; charset=utf-8",
});
check("passthrough /licence.js unchanged", js.text, "const x = 1;");
const api = await served("handlehistory.northforgelabs.dev", "/", '{"ok":true}', {
  contentType: "application/json",
});
check("passthrough non-HTML unchanged", api.text, '{"ok":true}');
const post = await served("handlehistory.northforgelabs.dev", "/", INDEX_HTML, { method: "POST" });
check("passthrough POST unchanged", post.text, INDEX_HTML);
const missing = await served("handlehistory.northforgelabs.dev", "/", INDEX_HTML, { status: 404 });
check("404 branded (not apex passthrough)", missing.text.includes("HandleHistory"), true);
const robots = await served("handlehistory.northforgelabs.dev", "/robots.txt", "User-agent: *", {
  contentType: "text/plain",
});
check("passthrough /robots.txt unchanged", robots.text, "User-agent: *");
// Paths outside the branded set stay untouched, including prefix
// lookalikes of the new /guides/ wildcard.
for (const path of ["/nav.html", "/trust-foo", "/guidesx", "/guides-foo/", "/404-foo"]) {
  const page = await served("handlehistory.northforgelabs.dev", path, TRUST_HTML);
  check(`passthrough ${path} unchanged`, page.text, TRUST_HTML);
}
// Real 404s are branded: title swaps apex brand for subdomain brand.
const notFound = await served("handlehistory.northforgelabs.dev", "/404", NOT_FOUND_HTML, { status: 404 });
check("404-status /404 title branded", notFound.text.includes("<title>Page not found — HandleHistory</title>"), true);
const unknown = await served("handlehistory.northforgelabs.dev", "/no-such-page", NOT_FOUND_HTML, { status: 404 });
check("404-status unknown path title branded", unknown.text.includes("<title>Page not found — HandleHistory</title>"), true);

// --- regression (issue #9): a literal tag name inside <style> or an
// HTML comment is raw text, not an element. Before the shim protected
// raw-text regions, `<footer>` in a CSS comment matched as the first
// <footer> and the footer SetText ate everything up to the real
// </footer> — the whole page body vanished from the served HTML.
{
  const tricky = `<!DOCTYPE html><html><head><title>t</title><style>/* note: the <footer> element is rewritten */\n.limits{color:red}</style></head><body><h1>h</h1><p class="sub">s</p><!-- a comment with a <footer> in it --><main><p id="marker">KEEP-ME-BODY</p></main><footer>old footer</footer></body></html>`;
  const out = await served("archivecheck.northforgelabs.dev", "/", tricky);
  check("style block with fake <footer> survives byte-identical",
    out.text.includes("/* note: the <footer> element is rewritten */"), true);
  check("body survives a fake <footer> in a style comment",
    out.text.includes("KEEP-ME-BODY"), true);
  // footerOf() matches the FIRST <footer in the text, which here is the
  // one inside the HTML comment — so assert on the real footer element
  // directly instead of through the helper.
  check("legacy footer without brand span untouched",
    out.text.includes("<footer>old footer</footer>"), true);
  check("comment with fake <footer> survives",
    out.text.includes("comment with a <footer> in it"), true);
}

// --- the static files themselves carry the apex brand ---
check("static index <title> has no wayback-social", titleOf(INDEX_HTML).includes("wayback-social"), false);
check("static index <title> is the apex brand", titleOf(INDEX_HTML), serverBrands.BRANDS.apex.seoTitle);
check("static index meta is the apex brand", metaContent(INDEX_HTML, "description"), serverBrands.BRANDS.apex.metaDescription);
check("static index JSON-LD name is the apex brand", jsonLd(INDEX_HTML).name, "ArchiveCheck");
check("static dashboard <title> has no wayback-social", titleOf(DASHBOARD_HTML).includes("wayback-social"), false);
check("static dashboard <title> is the apex brand", titleOf(DASHBOARD_HTML), serverBrands.BRANDS.apex.dashboardTitle);
check("static pricing <title> has no wayback-social", titleOf(PRICING_HTML).includes("wayback-social"), false);
check("static pricing <title> is the apex brand", titleOf(PRICING_HTML), "Pricing — ArchiveCheck");
check("static research <title> has no wayback-social", titleOf(RESEARCH_HTML).includes("wayback-social"), false);
check("static research <title> is the apex brand", titleOf(RESEARCH_HTML), "Research tools — ArchiveCheck");
check("static trust <title> has no wayback-social", titleOf(TRUST_HTML).includes("wayback-social"), false);
check("static trust <title> is the apex brand", unescapeAttr(titleOf(TRUST_HTML)), "Trust & safety — ArchiveCheck");
check("static guides <title> has no wayback-social", titleOf(GUIDES_HTML).includes("wayback-social"), false);
check("static guides <title> is the apex brand", titleOf(GUIDES_HTML), "ArchiveCheck guides — deleted posts, catfish, evidence");
check("static 404 <title> has no wayback-social", titleOf(NOT_FOUND_HTML).includes("wayback-social"), false);
check("static 404 <title> is the apex brand", titleOf(NOT_FOUND_HTML), "Page not found — ArchiveCheck");

{
  const app = await served("deletedproof.northforgelabs.dev", "/", INDEX_HTML);
  check("app og:image per-brand", metaContent(app.text, "og:image"), serverBrands.BRANDS.app.ogImage);
  check("app twitter:image per-brand", metaContent(app.text, "twitter:image"), serverBrands.BRANDS.app.ogImage);
  check("app favicon per-brand", app.text.includes('href="/favicon-app.svg"'), true);
  check("app ico per-brand", app.text.includes('href="/favicon-app.svg"'), true);
  check("app no binary ico link", app.text.includes(".ico"), false);
  check("app apple-touch per-brand", app.text.includes('href="/apple-touch-app.svg"'), true);
  check("app manifest per-brand", app.text.includes('href="/manifest-app.webmanifest"'), true);
  check("app application-name per-brand", app.text.includes('name="application-name" content="DeletedProof"'), true);
  check("app theme-color per-brand", metaContent(app.text, "theme-color"), serverBrands.BRANDS.app.theme.bg);
  const prev = await served("develop.deletedproof.pages.dev", "/?brand=legal", INDEX_HTML);
  check("staging preview title", titleOf(prev.text), serverBrands.BRANDS.legal.seoTitle);
  check("staging preview og:image", metaContent(prev.text, "og:image"), serverBrands.BRANDS.legal.ogImage);
  const prodPrev = await served("archivecheck.northforgelabs.dev", "/?brand=legal", INDEX_HTML);
  check("prod ignores preview", titleOf(prodPrev.text), serverBrands.BRANDS.apex.seoTitle);
  const prodPagesPrev = await served("deletedproof.pages.dev", "/dashboard?brand=legal", INDEX_HTML);
  check("prod pages.dev alias 301", prodPagesPrev.status, 301);
  check("prod pages.dev alias to canonical", prodPagesPrev.location,
    "https://archivecheck.northforgelabs.dev/dashboard?brand=legal");
  const aliasApi = await served("deletedproof.pages.dev", "/api/config", '{"ok":true}',
    { contentType: "application/json" });
  check("prod pages.dev /api not redirected", aliasApi.status, 200);
  for (const [oldHost, newHost] of [
    ["app.deletedproof.northforgelabs.dev", "deletedproof.northforgelabs.dev"],
    ["verify.deletedproof.northforgelabs.dev", "handlehistory.northforgelabs.dev"],
    ["osint.deletedproof.northforgelabs.dev", "posttrace.northforgelabs.dev"],
    ["legal.deletedproof.northforgelabs.dev", "pastproof.northforgelabs.dev"],
  ]) {
    const r = await served(oldHost, "/dashboard?x=1", DASHBOARD_HTML);
    check(`legacy ${oldHost} 301`, r.status, 301);
    check(`legacy ${oldHost} target`, r.location, `https://${newHost}/dashboard?x=1`);
  }
  const previewHost = await served("develop.deletedproof.pages.dev", "/", INDEX_HTML);
  check("preview pages.dev not redirected", previewHost.status, 200);
}
{
  const registry = await import("./_lib/brand-registry.js");
  const legacy = registry.mergeBrand(serverBrands.BRANDS.apex, {
    ...serverBrands.BRANDS.apex,
    faviconIco: "/favicon-apex.ico",
    appleTouchIcon: "/apple-touch-apex.png",
  });
  check("legacy D1 ico normalised to svg", legacy && legacy.faviconIco, "/favicon-apex.svg");
  check("legacy D1 apple-touch normalised to svg", legacy && legacy.appleTouchIcon, "/apple-touch-apex.svg");
}
console.log(`\n${passed}/${passed + failed} checks passed.`);
if (failed) {
  console.log("FAILURES:");
  for (const f of failures) console.log("  FAIL  " + f);
  process.exit(1);
}
console.log("All middleware checks passed.");
