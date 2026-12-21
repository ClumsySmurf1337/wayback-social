/* Node test for branding.js — no dependencies, no browser.
 * Run:  node web/branding.test.js
 * Exit 0 = every hostname resolves to the right brand and applyBranding
 * swaps title / meta / wordmark / tagline / accent / preset on a fake DOM.
 */
"use strict";
const { resolveBrand, getBrand, applyBranding, BRANDS, previewBrand, isStagingHost, mountBrandPreview, persistBrandPreview } = require("./branding.js");

let failures = 0;
function check(label, actual, expected) {
  const ok = actual === expected;
  if (!ok) failures += 1;
  console.log((ok ? "PASS" : "FAIL") + "  " + label + "  ->  " + JSON.stringify(actual) +
    (ok ? "" : "  (expected " + JSON.stringify(expected) + ")"));
}

const HOSTS = [
  // production (live host, canonical option b 2026-11-27 — the old
  // archivecheck.com test/production split is gone; both are this host)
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
  // fallbacks
  ["localhost", "apex", "ArchiveCheck"],
  ["127.0.0.1", "apex", "ArchiveCheck"],
  ["localhost:8000", "apex", "ArchiveCheck"],
  ["deletedproof.pages.dev", "apex", "ArchiveCheck"],
  ["wayback-social.pages.dev", "apex", "ArchiveCheck"],
  ["unknown.example.com", "apex", "ArchiveCheck"],
  ["APP.DELETEDPROOF.NORTHFORGELABS.DEV", "app", "DeletedProof"], // case-insensitive
  ["verify.deletedproof.northforgelabs.dev:443", "verify", "HandleHistory"], // port stripped
];
for (const [host, key, name] of HOSTS) {
  check("resolveBrand(" + host + ")", resolveBrand(host), key);
  check("getBrand(" + host + ").name", getBrand(host).name, name);
}

// Every brand: accent set, preset valid (or null), limits line present.
const PRESETS = new Set(["catfish", "relationship", "brand", "hiring", "legal", "journalist", "researcher"]);
for (const [key, b] of Object.entries(BRANDS)) {
  check("brand " + key + " accent", /^#[0-9A-Fa-f]{6}$/.test(b.accent), true);
  for (const f of ["bg", "surface", "accent", "ink", "text", "muted"]) {
    check("brand " + key + " theme." + f,
      !!(b.theme && /^#[0-9A-Fa-f]{6}$/.test(b.theme[f])), true);
  }
  check("brand " + key + " theme.accent === accent",
    b.theme && b.theme.accent.toLowerCase(), b.accent.toLowerCase());
  check("brand " + key + " preset valid", b.preset === null || PRESETS.has(b.preset), true);
  check("brand " + key + " footer has limits line", b.footer.includes("Found \u2260 guilty"), true);
  check("brand " + key + " footer names umbrella", b.footer.includes("ArchiveCheck"), true);
  check("brand " + key + " jsonLdName set", b.jsonLdName.length > 0, true);
}

// Fake-DOM applyBranding: one fake document per subdomain.
// fullPage=true mimics the homepage (<body data-brand-page="full">):
// title / wordmark / tagline / meta / JSON-LD / footer are rewritten.
// fullPage=false mimics any other page (pricing, research,
// dashboard): those stay untouched, but the nav wordmark, the
// accent var and body[data-brand] still follow the subdomain.
function fakeDoc(hostname, fullPage) {
  const metas = {};
  const els = {
    h1: { innerHTML: "" },
    sub: { textContent: "" },
    hero: { textContent: "" },
    footer: { textContent: "" },
    footWord: { innerHTML: "" },
    footTag: { textContent: "" },
    nav: { innerHTML: "" },
    ld: { textContent: JSON.stringify({ "@type": "SoftwareApplication", name: "wayback-social", description: "old" }) },
  };
  let clickedPreset = null;
  return {
    title: "",
    location: { hostname },
    documentElement: {
      _attrs: {},
      setAttribute(k, v) { this._attrs[k] = v; },
      style: { _props: {}, setProperty(k, v) { this._props[k] = v; } },
    },
    body: {
      _attrs: {},
      setAttribute(k, v) { this._attrs[k] = v; },
      getAttribute(k) { return k === "data-brand-page" ? (fullPage === false ? null : "full") : null; },
    },
    querySelector(sel) {
      if (sel === "h1") return els.h1;
      if (sel === ".sub") return els.sub;
      if (sel === "footer" || sel === "[data-brand-footer]") return els.footer;
      if (sel === "[data-brand-footer-wordmark]") return els.footWord;
      if (sel === "[data-brand-footer-tagline]") return els.footTag;
      if (sel === ".nav-wordmark") return els.nav;
      if (sel === 'script[type="application/ld+json"]') return els.ld;
      if (sel.startsWith('button[data-preset="')) {
        return { click() { clickedPreset = sel; } };
      }
      if (!metas[sel]) metas[sel] = { setAttribute(k, v) { this[k] = v; } };
      return metas[sel];
    },
    getElementById(id) { return id === "search-hero" ? els.hero : null; },
    _els: els, _metas: metas,
    get clickedPreset() { return clickedPreset; },
  };
}
for (const [host, key] of [
  ["verify.deletedproof.northforgelabs.dev", "verify"],
  ["osint.deletedproof.northforgelabs.dev", "osint"],
  ["legal.deletedproof.northforgelabs.dev", "legal"],
  ["app.deletedproof.northforgelabs.dev", "app"],
  ["archivecheck.northforgelabs.dev", "apex"],
]) {
  const doc = fakeDoc(host);
  const brand = applyBranding(doc, host);
  check("applyBranding(" + host + ").key", brand.key, key);
  check("applyBranding(" + host + ") title", doc.title, brand.seoTitle);
  check("applyBranding(" + host + ") h1", doc._els.h1.textContent, brand.hero);
  check("applyBranding(" + host + ") tagline", doc._els.sub.textContent, brand.tagline);
  check("applyBranding(" + host + ") hero", doc._els.hero.textContent, "Search the archive");
  check("applyBranding(" + host + ") footer", doc._els.footer.textContent, brand.footer);
  check("applyBranding(" + host + ") footer wordmark", doc._els.footWord.innerHTML, brand.wordmarkHtml);
  check("applyBranding(" + host + ") footer tagline", doc._els.footTag.textContent, brand.tagline);
  check("applyBranding(" + host + ") nav wordmark", doc._els.nav.innerHTML, brand.wordmarkHtml);
  check("applyBranding(" + host + ") accent var",
    doc.documentElement.style._props["--brand-accent"], brand.accent);
  check("applyBranding(" + host + ") html data-brand",
    doc.documentElement._attrs["data-brand"], key);
  for (const f of ["bg", "surface", "accent", "ink", "text", "muted"]) {
    check("applyBranding(" + host + ") --brand-" + f,
      doc.documentElement.style._props["--brand-" + f], brand.theme[f]);
  }
  check("applyBranding(" + host + ") body data-brand", doc.body._attrs["data-brand"], key);
  check("applyBranding(" + host + ") json-ld name",
    JSON.parse(doc._els.ld.textContent).name, brand.jsonLdName);
  if (brand.preset) {
    check("applyBranding(" + host + ") preset clicked",
      doc.clickedPreset, 'button[data-preset="' + brand.preset + '"]');
  }
}

// Non-full pages (pricing, research, dashboard): the page's own
// title and headings survive, but the nav wordmark, the accent var
// and body[data-brand] still follow the subdomain.
for (const [host, key] of [
  ["app.deletedproof.northforgelabs.dev", "app"],
  ["archivecheck.northforgelabs.dev", "apex"],
]) {
  const doc = fakeDoc(host, false);
  doc.title = "Pricing — ArchiveCheck";
  doc._els.h1.innerHTML = "Pricing";
  const brand = applyBranding(doc, host);
  check("non-full " + host + " title untouched", doc.title, "Pricing — ArchiveCheck");
  check("non-full " + host + " h1 untouched", doc._els.h1.innerHTML, "Pricing");
  check("non-full " + host + " tagline untouched", doc._els.sub.textContent, "");
  check("non-full " + host + " footer brand line", doc._els.footer.textContent, brand.footer);
  check("non-full " + host + " footer wordmark", doc._els.footWord.innerHTML, brand.wordmarkHtml);
  check("non-full " + host + " footer tagline", doc._els.footTag.textContent, brand.tagline);
  check("non-full " + host + " meta untouched", doc._metas['meta[name="description"]'], undefined);
  check("non-full " + host + " nav wordmark", doc._els.nav.innerHTML, brand.wordmarkHtml);
  check("non-full " + host + " accent var",
    doc.documentElement.style._props["--brand-accent"], brand.accent);
  check("non-full " + host + " html data-brand",
    doc.documentElement._attrs["data-brand"], key);
  for (const f of ["bg", "surface", "accent", "ink", "text", "muted"]) {
    check("non-full " + host + " --brand-" + f,
      doc.documentElement.style._props["--brand-" + f], brand.theme[f]);
  }
  check("non-full " + host + " body data-brand", doc.body._attrs["data-brand"], key);
  check("non-full " + host + " preset not clicked", doc.clickedPreset, null);
}

// Staging brand preview: ?brand= only on preview/localhost.
check("preview pages.dev", resolveBrand("develop.deletedproof.pages.dev", "?brand=legal"), "legal");
check("preview localhost", resolveBrand("localhost:8000", "?x=1&brand=osint"), "osint");
check("preview ignored on prod", resolveBrand("archivecheck.northforgelabs.dev", "?brand=legal"), "apex");
check("preview ignored on prod sub", resolveBrand("app.deletedproof.northforgelabs.dev", "?brand=legal"), "app");
check("preview invalid ignored", previewBrand("develop.deletedproof.pages.dev", "?brand=nope"), null);
check("staging host pages.dev", isStagingHost("develop.deletedproof.pages.dev"), true);
check("staging host hash preview", isStagingHost("abc123.deletedproof.pages.dev"), true);
check("staging host prod false", isStagingHost("deletedproof.northforgelabs.dev"), false);
// deletedproof.pages.dev is the Pages production alias (main), not staging.
check("prod pages.dev not staging", isStagingHost("deletedproof.pages.dev"), false);
check("preview ignored on prod pages.dev", resolveBrand("deletedproof.pages.dev", "?brand=legal"), "apex");
check("previewBrand null on prod pages.dev", previewBrand("deletedproof.pages.dev", "?brand=legal"), null);
check("mount selector null on prod pages.dev",
  mountBrandPreview({ body: {}, createElement: () => ({}) }, "deletedproof.pages.dev", ""), null);
// ?brand= persists across internal nav links on staging only.
{
  const mk = (href) => ({ _href: href, getAttribute() { return this._href; },
    setAttribute(k, v) { this._href = v; } });
  const links = [mk("/pricing.html"), mk("guides/?x=1#top"), mk("#main"),
    mk("mailto:sales@example.com"), mk("https://example.com/")];
  const doc = { location: { href: "https://develop.deletedproof.pages.dev/?brand=legal" },
    querySelectorAll: () => links };
  check("persist changed count", persistBrandPreview(doc, "develop.deletedproof.pages.dev", "?brand=legal"), 2);
  check("persist pricing", links[0]._href, "/pricing.html?brand=legal");
  check("persist guides keeps params/hash", links[1]._href, "/guides/?x=1&brand=legal#top");
  check("persist anchor untouched", links[2]._href, "#main");
  check("persist mailto untouched", links[3]._href, "mailto:sales@example.com");
  check("persist external untouched", links[4]._href, "https://example.com/");
  check("persist no-op on prod pages.dev",
    persistBrandPreview(doc, "deletedproof.pages.dev", "?brand=legal"), 0);
}
for (const [key, b] of Object.entries(BRANDS)) {
  check("brand " + key + " favicon", b.favicon, "/favicon-" + key + ".svg");
  check("brand " + key + " faviconIco", b.faviconIco, "/favicon-" + key + ".svg");
  check("brand " + key + " appleTouchIcon", b.appleTouchIcon, "/apple-touch-" + key + ".svg");
  check("brand " + key + " manifest", b.manifest, "/manifest-" + key + ".webmanifest");
  check("brand " + key + " ogImage ends", b.ogImage.endsWith("/og-" + key + ".png"), true);
}
console.log(failures === 0 ? "\nAll branding checks passed." : "\n" + failures + " check(s) FAILED.");
process.exit(failures === 0 ? 0 : 1);
