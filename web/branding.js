/* Dynamic per-subdomain branding — ONE web app, brand changes by hostname.
 *
 * Umbrella brand: ArchiveCheck (docs/naming-v2.md — the only shortlisted
 * name with a free .com, PyPI and GitHub). Each subdomain gets its own
 * display brand, chosen for THAT audience, all under the umbrella:
 *
 *   apex    ArchiveCheck   — marketing + free search (the umbrella itself)
 *   app     DeletedProof   — full console (deleted-only diff is the star)
 *   verify  HandleHistory  — daters / catfish check (the handle's past)
 *   osint   PostTrace      — researchers / journalists (trace the posts)
 *   legal   PastProof      — lawyers / paralegals (proof from the past)
 *
 * Collision notes (checked live 2026-11-26, see docs/subdomain-branding.md):
 * HandleCheck, SocialTrace, CatfishCheck, DateCheck, RealCheck, TrustCheck
 * and ProfileCheck ALL collide with live products in the trust/dating
 * space and are NOT used anywhere here. Subdomain brands do NOT need
 * their own .com — they live at <sub>.deletedproof.northforgelabs.dev
 * (production and test). The umbrella does NOT own archivecheck.com
 * yet (canonical option b, 2026-11-27); the subdomains borrow the
 * northforgelabs.dev host.
 *
 * Theme tokens (UI pack v2 brand-packs tokens.css): each brand carries
 * theme{bg,surface,accent,ink,text,muted} — apex bright indigo #454cd0
 * on #f5f6fa, app navy/teal, verify ocean, osint plum, legal
 * graphite/amber. applyBranding sets them as --brand-* vars on :root
 * plus data-brand on <html> (matching the pack's :root[data-brand]
 * selectors); body[data-brand] is kept for existing hooks.
 *
 * Honest-limits copy: every brand carries the same limits line and it is
 * applied on every subdomain — "Public archived posts only. Found ≠ guilty.
 * Not found ≠ not real." A brand swap never swaps the honesty out.
 *
 * This file is self-contained (no build step). It does NOT edit config.js
 * or index.html — see docs/subdomain-branding.md for the wiring snippet.
 * It is safe to load in Node for testing: the browser auto-apply only
 * runs when window + document exist.
 *
 * The BRANDS table below is GENERATED from web/brands.json (the single
 * source of truth) — edit the JSON and run scripts/sync_brands.py,
 * never the block between the GENERATED BRANDS markers. The same JSON
 * also generates functions/_lib/brands.js for the server-side
 * middleware, so client and server can never drift.
 */
(function (root) {
  "use strict";

  var LIMITS_LINE =
    "Public archived posts only. Found \u2260 guilty. Not found \u2260 not real.";

  var UMBRELLA = "ArchiveCheck";

  /* One entry per subdomain. `key` is the subdomain label used by the
   * matcher below. Fields:
   *   name         display brand name (wordmark)
   *   wordmarkHtml h1 innerHTML — second word wrapped for accent styling
   *   tagline      one line under the wordmark (the .sub paragraph)
   *   hero         the search-section headline promise (data attribute;
   *                index.html wires it to the #search h2 via the snippet)
   *   accent       pack accent colour (=== theme.accent)
   *   theme        {bg,surface,accent,ink,text,muted} #RRGGBB tokens,
   *                applied as --brand-bg/-surface/-accent/-ink/-text/-muted
   *   preset       default preset id (catfish/relationship/brand/hiring/
   *                legal/journalist/researcher) — applied if the page has
   *                a button[data-preset] control for it (button-scoped:
   *                the body also carries data-preset once active)
   *   seoTitle / metaDescription / jsonLdName  per-subdomain SEO
   *   footer       footer line (always ends with the limits line)
   */
  // BEGIN GENERATED BRANDS
  var BRANDS = {
  "apex": {
    "accent": "#454cd0",
    "appleTouchIcon": "/apple-touch-apex.svg",
    "canonical": "https://deletedproof.northforgelabs.dev/",
    "dashboardTitle": "Dashboard — DeletedProof",
    "favicon": "/favicon-apex.svg",
    "faviconIco": "/favicon-apex.svg",
    "footer": "DeletedProof by ArchiveCheck · Public archived posts only. Found ≠ guilty. Not found ≠ not real.",
    "hero": "What did they post — and what did they delete?",
    "jsonLdName": "DeletedProof by ArchiveCheck",
    "key": "apex",
    "manifest": "/manifest-apex.webmanifest",
    "metaDescription": "Search archived and deleted posts from X, Instagram, TikTok, YouTube & more in the DeletedProof index. Free search; packs $9+.",
    "name": "DeletedProof",
    "ogImage": "https://deletedproof.northforgelabs.dev/og-apex.png",
    "preset": null,
    "seoTitle": "DeletedProof — Find deleted posts & check any profile in the archive",
    "tagline": "Check the archive before you trust the profile.",
    "theme": {
      "accent": "#454cd0",
      "bg": "#f5f6fa",
      "ink": "#ffffff",
      "muted": "#526078",
      "surface": "#ffffff",
      "text": "#202c44"
    },
    "wordmarkHtml": "Deleted<span>Proof</span>"
  },
  "app": {
    "accent": "#53dacb",
    "appleTouchIcon": "/apple-touch-app.svg",
    "canonical": "https://app.deletedproof.northforgelabs.dev/",
    "dashboardTitle": "Dashboard — DeletedProof",
    "favicon": "/favicon-app.svg",
    "faviconIco": "/favicon-app.svg",
    "footer": "DeletedProof by ArchiveCheck · Public archived posts only. Found ≠ guilty. Not found ≠ not real.",
    "hero": "The full console — broad search, batch, deleted-only diff and evidence packs.",
    "jsonLdName": "DeletedProof by ArchiveCheck",
    "key": "app",
    "manifest": "/manifest-app.webmanifest",
    "metaDescription": "The ArchiveCheck console: broad search across 14 networks, batch searches, deleted-only diff and evidence-pack export.",
    "name": "DeletedProof",
    "ogImage": "https://app.deletedproof.northforgelabs.dev/og-app.png",
    "preset": null,
    "seoTitle": "DeletedProof — ArchiveCheck console: deleted posts, batch, evidence",
    "tagline": "Every capture. Every deletion. One console. Proof a post existed, dated and sourced.",
    "theme": {
      "accent": "#53dacb",
      "bg": "#0b111c",
      "ink": "#092d29",
      "muted": "#a5b6c9",
      "surface": "#131d2c",
      "text": "#e8f0f7"
    },
    "wordmarkHtml": "Deleted<span>Proof</span>"
  },
  "legal": {
    "accent": "#e3b66c",
    "appleTouchIcon": "/apple-touch-legal.svg",
    "canonical": "https://legal.deletedproof.northforgelabs.dev/",
    "dashboardTitle": "Dashboard — PastProof",
    "favicon": "/favicon-legal.svg",
    "faviconIco": "/favicon-legal.svg",
    "footer": "PastProof by ArchiveCheck · Triage, not court-ready. Public archived posts only. Found ≠ guilty. Not found ≠ not real.",
    "hero": "For lawyers and paralegals — evidence packs, citation format, replay links. Triage, not court-ready.",
    "jsonLdName": "PastProof by ArchiveCheck",
    "key": "legal",
    "manifest": "/manifest-legal.webmanifest",
    "metaDescription": "PastProof by ArchiveCheck: archived posts, dated and sourced, for legal triage. Evidence packs with SHA-256 manifests. Triage, not court-ready.",
    "name": "PastProof",
    "ogImage": "https://legal.deletedproof.northforgelabs.dev/og-legal.png",
    "preset": "legal",
    "seoTitle": "PastProof — Archived social media evidence for lawyers & paralegals",
    "tagline": "Proof from the past — archived posts, dated and sourced, ready to cite.",
    "theme": {
      "accent": "#e3b66c",
      "bg": "#191b1a",
      "ink": "#30220d",
      "muted": "#b0b9a8",
      "surface": "#242925",
      "text": "#e4e7de"
    },
    "wordmarkHtml": "Past<span>Proof</span>"
  },
  "osint": {
    "accent": "#d1adff",
    "appleTouchIcon": "/apple-touch-osint.svg",
    "canonical": "https://osint.deletedproof.northforgelabs.dev/",
    "dashboardTitle": "Dashboard — PostTrace",
    "favicon": "/favicon-osint.svg",
    "faviconIco": "/favicon-osint.svg",
    "footer": "PostTrace by ArchiveCheck · Public archived posts only. Found ≠ guilty. Not found ≠ not real.",
    "hero": "For researchers and journalists — batch, date ranges, deleted-only diff, evidence packs.",
    "jsonLdName": "PostTrace by ArchiveCheck",
    "key": "osint",
    "manifest": "/manifest-osint.webmanifest",
    "metaDescription": "PostTrace by ArchiveCheck: trace a handle's posts across 14 networks. Batch, deleted-only diff, replay text and citable evidence packs for researchers.",
    "name": "PostTrace",
    "ogImage": "https://osint.deletedproof.northforgelabs.dev/og-osint.png",
    "preset": "journalist",
    "seoTitle": "PostTrace — OSINT archive search for journalists & researchers",
    "tagline": "Trace their posts across 14 networks — what they said, when, and what vanished.",
    "theme": {
      "accent": "#d1adff",
      "bg": "#191423",
      "ink": "#291a40",
      "muted": "#c4b7d4",
      "surface": "#241e31",
      "text": "#f4eefc"
    },
    "wordmarkHtml": "Post<span>Trace</span>"
  },
  "verify": {
    "accent": "#91c5ff",
    "appleTouchIcon": "/apple-touch-verify.svg",
    "canonical": "https://verify.deletedproof.northforgelabs.dev/",
    "dashboardTitle": "Dashboard — HandleHistory",
    "favicon": "/favicon-verify.svg",
    "faviconIco": "/favicon-verify.svg",
    "footer": "HandleHistory by ArchiveCheck · Public archived posts only. Found ≠ guilty. Not found ≠ not real.",
    "hero": "Check their past before you meet them — old posts, old bios, old handles.",
    "jsonLdName": "HandleHistory by ArchiveCheck",
    "key": "verify",
    "manifest": "/manifest-verify.webmanifest",
    "metaDescription": "Before you meet them, check what they posted before. HandleHistory searches the archive for a dating profile's posts and handles — and what was deleted.",
    "name": "HandleHistory",
    "ogImage": "https://verify.deletedproof.northforgelabs.dev/og-verify.png",
    "preset": "catfish",
    "seoTitle": "HandleHistory — Is this a catfish? Check a dating profile's past posts",
    "tagline": "Is your match who they say they are? Read their handle's history before you meet.",
    "theme": {
      "accent": "#91c5ff",
      "bg": "#0b1727",
      "ink": "#10233e",
      "muted": "#b1c4dc",
      "surface": "#14243a",
      "text": "#eff6ff"
    },
    "wordmarkHtml": "Handle<span>History</span>"
  }
};
  // END GENERATED BRANDS

  var SUBDOMAINS = ["app", "verify", "osint", "legal"];

  /* Resolve a hostname to a brand key. Works for:
   *   production:  deletedproof.northforgelabs.dev,
   *                app.deletedproof.northforgelabs.dev, ...
   *   test:        deletedproof.northforgelabs.dev,
   *                app.deletedproof.northforgelabs.dev, ...
   *   legacy test: <project>.pages.dev, localhost, 127.0.0.1
   * Anything unknown (or bare) falls back to the umbrella (apex).
   * "www." is stripped; ports are stripped; case is ignored.
   */
  /* Staging = localhost or a Pages *preview* host
   * (<branch|hash>.deletedproof.pages.dev, e.g. develop.…).
   * deletedproof.pages.dev itself is the Pages *production* alias
   * for main, so it must never get the preview selector / ?brand=. */
  function isStagingHost(hostname) {
    var host = String(hostname || "").toLowerCase().replace(/:\d+$/, "");
    return host === "localhost" || host === "127.0.0.1" ||
      /^[a-z0-9-]+\.deletedproof\.pages\.dev$/.test(host);
  }
  /* Staging-only brand preview: ?brand=app|verify|osint|legal|apex
   * on Pages preview / localhost. Ignored on production hosts so a
   * shared link can never rebrand a live subdomain. */
  function previewBrand(hostname, search) {
    if (!isStagingHost(hostname)) return null;
    var m = String(search || "").match(/[?&]brand=([a-z]+)(?:&|$)/);
    return m && BRANDS[m[1]] ? m[1] : null;
  }
  function resolveBrand(hostname, search) {
    var preview = previewBrand(hostname, search);
    if (preview) return preview;
    var host = String(hostname || "").toLowerCase().replace(/:\d+$/, "");
    if (host === "www.") host = "";
    if (host.indexOf("www.") === 0) host = host.slice(4);
    if (!host || host === "localhost" || host === "127.0.0.1") return "apex";
    if (/\.pages\.dev$/.test(host)) return "apex"; // Pages preview hosts
    // Test hosts: <sub>.deletedproof.northforgelabs.dev
    var m = host.match(/^([a-z]+)\.deletedproof\.northforgelabs\.dev$/);
    if (m && SUBDOMAINS.indexOf(m[1]) !== -1) return m[1];
    if (host === "deletedproof.northforgelabs.dev") return "apex";
    // Production hosts: <sub>.deletedproof.northforgelabs.dev
    var p = host.match(/^([a-z]+)\.deletedproof\.northforgelabs\.dev$/);
    if (p && SUBDOMAINS.indexOf(p[1]) !== -1) return p[1];
    if (host === "deletedproof.northforgelabs.dev") return "apex";
    // Generic fallback: first label, if it is a known subdomain.
    var first = host.split(".")[0];
    if (SUBDOMAINS.indexOf(first) !== -1 && host.split(".").length >= 3) return first;
    return "apex";
  }

  function getBrand(hostname, search) {
    return BRANDS[resolveBrand(hostname, search)] || BRANDS.apex;
  }

  /* Swap the page to a brand. `doc` defaults to the global document;
   * passing a fake document lets tests drive this in Node. Every lookup
   * is guarded — a missing element is skipped, never an exception — so
   * the file is safe to load on dashboard.html or any future page that
   * only has some of these hooks.
   *
   * Hooks it looks for (index.html wiring snippet adds the ids):
   *   <title>, meta[name=description], meta[property=og:*],
   *   meta[name=twitter:*], link[rel=canonical],
   *   script[type="application/ld+json"], h1 (wordmark),
   *   .sub (tagline), #search-hero (hero line), footer (footer line),
   *   [data-preset="<id>"] (default preset control, button-scoped).
   * Those page-copy rewrites only run on a page that opts in with
   * <body data-brand-page="full"> (the homepage). Every other page
   * keeps its own title and headings — branding.js still sets
   * the --brand-* theme vars and data-brand on <html>,
   * body[data-brand] / [data-umbrella] / [data-default-preset],
   * and the nav wordmark (.nav-wordmark), so the nav and theme
   * follow the subdomain everywhere.
   */
  function applyBranding(doc, hostname, search) {
    doc = doc || (typeof document !== "undefined" ? document : null);
    if (!doc) return null;
    var brand = getBrand(hostname || (doc.location && doc.location.hostname) || "",
      search !== undefined ? search : (doc.location && doc.location.search) || "");
    var root = doc.documentElement;
    var body = doc.body;
    // Full page-brand rewriting (title, wordmark, tagline, meta,
    // JSON-LD, footer, default preset) only on a page that opts in
    // with <body data-brand-page="full"> — the homepage. Without it
    // a page keeps its own title and headings (the dashboard's "My
    // dashboard", the pricing page's "Pricing", ...); the old code
    // rewrote the first h1 and the title on every page that loaded
    // this file, which clobbered exactly those headings.
    var fullPage = !!(body && body.getAttribute && body.getAttribute("data-brand-page") === "full");

    if (fullPage && doc.title !== undefined) doc.title = brand.seoTitle;

    function setMeta(selector, attr, value) {
      var el = doc.querySelector && doc.querySelector(selector);
      if (el && el.setAttribute) el.setAttribute(attr, value);
    }
    // Per-brand icon / social image / browser chrome colour on
    // every page (middleware does the same server-side).
    setMeta('link[rel="icon"][type="image/svg+xml"]', "href", brand.favicon);
    setMeta('link[data-icon="ico"]', "href", brand.faviconIco);
    setMeta('link[rel="apple-touch-icon"]', "href", brand.appleTouchIcon);
    setMeta('link[rel="manifest"]', "href", brand.manifest);
    setMeta('meta[name="application-name"]', "content", brand.name);
    setMeta('meta[name="apple-mobile-web-app-title"]', "content", brand.name);
    setMeta('meta[property="og:image"]', "content", brand.ogImage);
    setMeta('meta[name="twitter:image"]', "content", brand.ogImage);
    setMeta('meta[property="og:image:alt"]', "content",
      brand.name + " — " + brand.tagline);
    if (brand.theme && brand.theme.bg)
      setMeta('meta[name="theme-color"]', "content", brand.theme.bg);
    if (fullPage) {
      setMeta('meta[name="description"]', "content", brand.metaDescription);
      setMeta('meta[property="og:title"]', "content", brand.seoTitle);
      setMeta('meta[property="og:description"]', "content", brand.metaDescription);
      setMeta('meta[property="og:site_name"]', "content", brand.name);
      setMeta('meta[name="twitter:title"]', "content", brand.seoTitle);
      setMeta('meta[name="twitter:description"]', "content", brand.metaDescription);
      // Canonical only on production hosts — test hosts keep theirs.
      var host = String(hostname || (doc.location && doc.location.hostname) || "").toLowerCase();
      if (host === "deletedproof.northforgelabs.dev" || /\.deletedproof\.northforgelabs\.dev$/.test(host)) {
        setMeta('link[rel="canonical"]', "href", brand.canonical);
        setMeta('meta[property="og:url"]', "content", brand.canonical);
      }
    }

    if (fullPage) {
      var ld = doc.querySelector && doc.querySelector('script[type="application/ld+json"]');
      if (ld) {
        try {
          var data = JSON.parse(ld.textContent || "{}");
          data.name = brand.jsonLdName;
          data.description = brand.metaDescription;
          ld.textContent = JSON.stringify(data);
        } catch (e) { /* leave the JSON-LD untouched if it will not parse */ }
      }
    }

    if (fullPage) {
      var h1 = doc.querySelector && doc.querySelector("h1");
      if (h1) h1.textContent = brand.hero;
      var sub = doc.querySelector && doc.querySelector(".sub");
      if (sub) sub.textContent = brand.tagline;
      var hero = doc.getElementById && doc.getElementById("search-hero");
      if (hero) hero.textContent = "Search the archive";
    }
    // Footer brand line on EVERY page (not just the homepage):
    // subdomains showed the apex footer — and the dashboard a stale
    // "Local-first" line — because only fullPage swapped it
    // (2026-12-14). Only the [data-brand-footer] span is swapped,
    // so operator/Terms/Privacy links and page extras survive.
    var footSpan = doc.querySelector && doc.querySelector("[data-brand-footer]");
    if (footSpan) footSpan.textContent = brand.footer;
    else if (fullPage) {
      var foot = doc.querySelector && doc.querySelector("footer");
      if (foot) foot.textContent = brand.footer;
    }
    // Nav sign-in label from the last known auth state (auth.js
    // writes ws_auth_hint on sync/sign-out): pages without Clerk
    // (trust, guides, sample) must not say "Sign in" to a signed-in
    // user. auth-ui.js corrects it live where Clerk loads.
    try {
      var navSignin = doc.querySelector && doc.querySelector(".nav-signin");
      var hint = (typeof localStorage !== "undefined") &&
        localStorage.getItem("ws_auth_hint");
      if (navSignin && hint === "1") {
        navSignin.textContent = "My account";
        if (navSignin.setAttribute) navSignin.setAttribute("href", "/dashboard.html");
      } else if (navSignin && hint !== "0" &&
          !(doc.querySelector && doc.querySelector('script[src*="auth-ui.js"]'))) {
        /* No Clerk on this page (trust/sample/guides/legal): nothing
         * will confirm auth, so reveal the default Sign in label
         * instead of leaving it invisible forever. Hint=1 above
         * still wins — a logged-in user never sees Sign in. */
        if (root && root.setAttribute) root.setAttribute("data-auth-state", "signed-out");
      }
    } catch (e) { /* hint is cosmetic only */ }

    try {
      if (doc.querySelectorAll) doc.querySelectorAll('a[href="/dashboard.html"],a[href="/research.html"],a[href="dashboard.html"],a[href="research.html"]').forEach(function (a) {
        // Header auth CTAs link to the dashboard but are signed-out
        // chrome (Sign in / Get started) — never tag them auth-in,
        // or site.css hides sign-up from signed-out visitors.
        if (a.classList && (a.classList.contains("nav-signin") ||
            a.classList.contains("v5-get-started"))) return;
        if (a.classList && a.classList.add) a.classList.add("auth-in");
        else a.className = (a.className || "") + " auth-in";
      });
    } catch (e) {}
    // Sidebar icons (TailAdmin shell): inline SVG per nav target,
    // injected once so every page/host shares the same icon set.
    try {
      var ICONS = {
        "/": '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
        "/pricing.html": '<path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
        "/research.html": '<path d="M14.7 6.3a4.5 4.5 0 0 0-6 6L3 18l3 3 5.7-5.7a4.5 4.5 0 0 0 6-6L14 13l-3-3 3.7-3.7z"/>',
        "/guides/": '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
        "/trust.html": '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
        "/dashboard.html": '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>'
      };
      if (doc.querySelectorAll) doc.querySelectorAll(".app-shell-nav .nav-link").forEach(function (a) {
        var href = a.getAttribute && a.getAttribute("href");
        if (!ICONS[href] || a.querySelector("svg")) return;
        a.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[href] + "</svg><span>" + a.textContent + "</span>";
      });
    } catch (e) { /* icons are cosmetic */ }

    // Sidebar groups + mobile bottom nav (TailAdmin shell):
    // Menu / Tools / Resources labels in the sidebar; a fixed
    // bottom bar (Search, Dashboard, Pricing, Research) on mobile
    // so the main destinations are one thumb-tap away.
    try {
      var links = doc.querySelectorAll ? doc.querySelectorAll(".app-shell-nav .nav-link") : [];
      var GROUPS = { "/": "Menu", "/research.html": "Tools", "/guides/": "Resources" };
      links.forEach(function (a) {
        var href = a.getAttribute && a.getAttribute("href");
        if (!GROUPS[href] || !a.parentNode || a.previousElementSibling &&
            a.previousElementSibling.className === "nav-group") return;
        var g = doc.createElement("div");
        g.className = "nav-group"; g.textContent = GROUPS[href];
        a.parentNode.insertBefore(g, a);
      });
      if (doc.body && !doc.querySelector(".mobile-bottom-nav")) {
        var here = (typeof window !== "undefined" && window.location.pathname) || "/";
        /* John design rule: signed-out = home/sample/limited
         * search, NO dashboard tab; signed-in = dashboard tabs.
         * CSS shows/hides by auth state/hint. */
        /* Bottom tab bar is app chrome (M3/HIG 3-5 destinations):
         * signed-in only. Signed-out mobile = top bar + search. */
        var items = [["/?search=1", "Search", "auth-in"],
                     ["/dashboard.html", "Dashboard", "auth-in"],
                     ["/research.html", "Research", "auth-in"],
                     ["/dashboard.html#account-card", "Account", "auth-in"]];
        var bar = doc.createElement("nav");
        bar.className = "mobile-bottom-nav";
        bar.setAttribute("aria-label", "Primary");
        bar.innerHTML = items.map(function (it) {
          var active = here === it[0] || (it[0] !== "/" && here.indexOf(it[0].replace(".html", "")) === 0);
          var cls = (it[2] || "") + (active ? " active" : "");
          return '<a href="' + it[0] + '"' + (cls ? ' class="' + cls + '"' : "") +
            (active ? ' aria-current="page"' : "") + ">" + it[1] + "</a>";
        }).join("");
        doc.body.appendChild(bar);
      }
    } catch (e) { /* nav extras are cosmetic */ }

    // SaaS shell split (research: docs/ui-saas-shell-research-2026-12-14.md):
    // signed-out nav/footer = Search/Pricing/Guides/Trust, never
    // Dashboard/Research; signed-in = Dashboard/Search/Research/
    // Account. Pricing is marketing-only, never in app shell. Tag links by href; site.css shows/hides by auth
    // state/hint, so no flash either way. Inject Dashboard link
    // into navs that ship without one (only dashboard.html has it).
    try {
      var AUTH_IN = { "/dashboard.html": 1, "/research.html": 1 };
      var AUTH_OUT = { "/guides/": 1, "/trust.html": 1, "/sample.html": 1, "/pricing.html": 1 };
      var navLinks = doc.querySelector(".app-shell-nav .nav-links");
      if (navLinks && !navLinks.querySelector('a[href="/dashboard.html"]')) {
        var dash = doc.createElement("a");
        dash.className = "nav-link auth-in";
        dash.setAttribute("href", "/dashboard.html");
        dash.textContent = "Dashboard";
        var first = navLinks.querySelector("a");
        if (first && first.nextSibling) navLinks.insertBefore(dash, first.nextSibling);
        else navLinks.appendChild(dash);
      }
      if (doc.querySelectorAll) doc.querySelectorAll(
        ".app-shell-nav .nav-link, .footer-links a").forEach(function (a) {
        var href = a.getAttribute && a.getAttribute("href");
        if (AUTH_IN[href]) a.classList.add("auth-in");
        if (AUTH_OUT[href]) a.classList.add("auth-out");
      });
    } catch (e) { /* shell split is cosmetic; gates still enforce */ }

    // Nav wordmark — every page that carries the nav (web/nav.html).
    var navWord = doc.querySelector && doc.querySelector(".nav-wordmark");
    if (navWord) navWord.innerHTML = brand.wordmarkHtml;

    if (root && root.setAttribute) {
      root.setAttribute("data-brand", brand.key);
      /* Bootstrap color mode (5.3 docs): dark brands get dark
       * chevrons/close buttons/form assets, apex stays light. */
      root.setAttribute("data-bs-theme", brand.key === "apex" ? "light" : "dark");
    }
    if (root && root.style && root.style.setProperty) {
      var theme = brand.theme || {};
      // --brand-accent kept (existing CSS/hooks); theme.accent === accent.
      root.style.setProperty("--brand-accent", theme.accent || brand.accent);
      if (theme.bg) root.style.setProperty("--brand-bg", theme.bg);
      if (theme.surface) root.style.setProperty("--brand-surface", theme.surface);
      if (theme.ink) root.style.setProperty("--brand-ink", theme.ink);
      if (theme.text) root.style.setProperty("--brand-text", theme.text);
      if (theme.muted) root.style.setProperty("--brand-muted", theme.muted);
    }
    if (body) {
      if (body.setAttribute) {
        body.setAttribute("data-brand", brand.key);
        body.setAttribute("data-umbrella", UMBRELLA);
        if (brand.preset) body.setAttribute("data-default-preset", brand.preset);
      }
      if (fullPage && brand.preset && doc.querySelector) {
        var presetEl = doc.querySelector('button[data-preset="' + brand.preset + '"]');
        if (presetEl && presetEl.click) presetEl.click();
      }
    }
    return brand;
  }

  /* Keep ?brand= across internal navigation on staging: without
   * this, clicking Pricing/Guides/etc. drops the param and the
   * preview silently reverts to apex. Same-origin links only;
   * anchors, mailto/tel and external links are untouched. */
  function persistBrandPreview(doc, hostname, search) {
    var brand = previewBrand(hostname, search);
    if (!brand || !doc || !doc.querySelectorAll || !doc.location) return 0;
    var base;
    try { base = new URL(doc.location.href); } catch (e) { return 0; }
    var changed = 0;
    doc.querySelectorAll("a[href]").forEach(function (a) {
      var href = a.getAttribute && a.getAttribute("href");
      if (!href || href.charAt(0) === "#") return;
      var url;
      try { url = new URL(href, base); } catch (e) { return; }
      if (url.origin !== base.origin) return;
      if (url.searchParams.get("brand") === brand) return;
      url.searchParams.set("brand", brand);
      a.setAttribute("href", url.pathname + url.search + url.hash);
      changed += 1;
    });
    return changed;
  }

  /* Staging brand-preview selector (Pages preview / localhost
   * only): a small labelled select that reloads with ?brand=<key>,
   * so every variant can be QA'd from one preview deploy. Never
   * injected on production hosts. */
  function mountBrandPreview(doc, hostname, search) {
    if (!doc || !doc.body || !doc.createElement) return null;
    if (!isStagingHost(hostname)) return null;
    if (doc.getElementById && doc.getElementById("brand-preview")) return null;
    var wrap = doc.createElement("div");
    wrap.id = "brand-preview"; wrap.className = "brand-preview";
    var label = doc.createElement("label");
    label.htmlFor = "brand-preview-select";
    label.textContent = "Brand preview (staging)";
    var select = doc.createElement("select");
    select.id = "brand-preview-select";
    Object.keys(BRANDS).forEach(function (key) {
      var opt = doc.createElement("option");
      opt.value = key; opt.textContent = BRANDS[key].name;
      select.appendChild(opt);
    });
    select.value = resolveBrand(hostname, search);
    select.addEventListener("change", function () {
      var url = new URL(doc.location.href);
      url.searchParams.set("brand", select.value);
      doc.location.href = url.toString();
    });
    wrap.appendChild(label); wrap.appendChild(select);
    doc.body.appendChild(wrap);
    return wrap;
  }

  var api = {
    UMBRELLA: UMBRELLA,
    BRANDS: BRANDS,
    LIMITS_LINE: LIMITS_LINE,
    resolveBrand: resolveBrand,
    getBrand: getBrand,
    applyBranding: applyBranding,
    isStagingHost: isStagingHost,
    previewBrand: previewBrand,
    mountBrandPreview: mountBrandPreview,
    persistBrandPreview: persistBrandPreview,
  };

  // Browser: expose globally and auto-apply on load.
  if (typeof window !== "undefined") {
    window.ArchiveBranding = api;
    var boot = function () {
      applyBranding(document, window.location.hostname, window.location.search);
      mountBrandPreview(document, window.location.hostname, window.location.search);
      persistBrandPreview(document, window.location.hostname, window.location.search);
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot);
    } else {
      boot();
    }
  }
  // Node / tests.
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root && typeof root === "object") root.ArchiveBranding = api;
})(typeof self !== "undefined" ? self : this);
