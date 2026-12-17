"""Static SEO gates for web/ — the gaps found live 2026-12-11.

Live audit that day: /og.png served 200 text/html (binary never
pushed), unknown paths served 200 HTML (soft 404, no 404.html),
no favicon <link> anywhere, /nav fragment indexable, branded
subdomain roots missing from the sitemap, trust.html had no
JSON-LD, research meta description was 165 chars. These tests pin
the fixes so they cannot silently regress; scripts/seo_check.py
covers the served/live side.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
PAGES = sorted(p for p in WEB.rglob("*.html") if p.name != "nav.html")
INDEXABLE = [p for p in PAGES if p.name not in ("dashboard.html", "404.html")]


def test_404_page_exists_and_is_noindex():
    html = (WEB / "404.html").read_text()
    assert 'name="robots" content="noindex' in html
    assert 'href="/"' in html  # a way back home, not a dead end


def test_every_page_links_favicon_and_theme_color():
    for p in PAGES:
        html = p.read_text()
        assert 'rel="icon" data-icon="ico" type="image/svg+xml" href="/favicon-apex.svg"' in html, p
        assert ".ico" not in html, p  # binary icons never deployed (404 live)
        assert 'sizes="any"' not in html, p  # ico sizes=any beats per-brand SVG in Chrome
        assert 'rel="apple-touch-icon" href="/apple-touch-apex.svg"' in html, p
        assert 'rel="manifest" href="/manifest-apex.webmanifest"' in html, p
        assert 'name="application-name" content="DeletedProof"' in html, p
        assert 'name="theme-color"' in html, p
    assert (WEB / "favicon.ico").is_file()
    for key in ("apex", "app", "verify", "osint", "legal"):
        # Deployed icons are SVG (vector favicon + base64-PNG wrappers);
        # binary .ico/.png stay local until a real git checkout push.
        for name in (f"favicon-{key}.svg", f"apple-touch-{key}.svg",
                     f"icon-{key}-192.svg", f"icon-{key}-512.svg",
                     f"manifest-{key}.webmanifest"):
            assert (WEB / name).is_file(), name
            if name.endswith(".svg"):
                assert "data:image/png;base64," in (WEB / name).read_text() or name.startswith("favicon-"), name
        manifest = json.loads((WEB / f"manifest-{key}.webmanifest").read_text())
        assert manifest["short_name"] and manifest["icons"], key
        for icon in manifest["icons"]:
            assert icon["src"].endswith(".svg") and icon["type"] == "image/svg+xml", icon
            assert (WEB / icon["src"].lstrip("/")).is_file(), icon


def test_indexable_pages_have_complete_meta():
    for p in INDEXABLE:
        html = p.read_text()
        for needle in ('rel="canonical"', 'property="og:title"',
                       'property="og:image"', 'property="og:image:alt"',
                       'name="twitter:card"', 'application/ld+json'):
            assert needle in html, f"{p}: missing {needle}"
        m = re.search(r'name="description" content="([^"]*)"', html)
        assert m and 50 <= len(m.group(1)) <= 160, \
            f"{p}: description {len(m.group(1)) if m else 0} chars"


def test_jsonld_parses_everywhere():
    for p in PAGES:
        for m in re.finditer(r'application/ld\+json">(.*?)</script>',
                             p.read_text(), re.S):
            json.loads(m.group(1))  # raises on invalid JSON-LD


def test_robots_blocks_fragment_and_api_but_not_dashboard():
    robots = (WEB / "robots.txt").read_text()
    assert "Disallow: /nav" in robots
    assert "Disallow: /api/" in robots
    # /dashboard carries noindex — blocking it in robots.txt would
    # stop crawlers ever seeing that noindex.
    assert "Disallow: /dashboard" not in robots
    assert "Sitemap: https://deletedproof.northforgelabs.dev/sitemap.xml" in robots


def test_sitemap_valid_and_covers_subdomains_and_guides():
    tree = ElementTree.parse(WEB / "sitemap.xml")
    ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    locs = [e.text for e in tree.getroot().findall(".//sm:loc", ns)]
    assert len(locs) == len(set(locs)), "duplicate sitemap URLs"
    for host in ("deletedproof", "app.deletedproof", "verify.deletedproof",
                 "osint.deletedproof", "legal.deletedproof"):
        assert f"https://{host}.northforgelabs.dev/" in locs, host
    for guide in (WEB / "guides").iterdir():
        if guide.is_dir():
            assert any(f"/guides/{guide.name}/" in loc for loc in locs), guide
    # Every apex sitemap path maps to a real page in web/.
    for loc in locs:
        if loc.startswith("https://deletedproof.northforgelabs.dev"):
            path = loc.removeprefix("https://deletedproof.northforgelabs.dev")
            candidate = WEB / path.strip("/")
            assert candidate.is_dir() or (WEB / f"{path.strip('/')}.html").is_file() \
                or path == "/", loc
