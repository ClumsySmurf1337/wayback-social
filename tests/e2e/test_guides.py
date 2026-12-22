"""Guide pages (issue #10) — Playwright smoke tests.

Each of the 10 content pieces + the guides index must load (200),
carry its own title/meta/OG/Twitter/canonical/JSON-LD, contain no CLI
text (the CLI is internal only — no commands, no pipx, no "command
line"), show the honest-limits line, and have internal links that
resolve. Static pages: the SSR middleware does not rewrite them, so
the meta on disk is what crawlers see.
"""
import json
from urllib.parse import urljoin

import pytest

from conftest import BASE_URL

GUIDES = [
    ("guides/", "CollectionPage"),
    ("guides/find-deleted-tweets/", "Article"),
    ("guides/find-deleted-instagram-posts/", "Article"),
    ("guides/catfish-check-5-minutes/", "Article"),
    ("guides/evidence-pack-for-lawyers/", "Article"),
    ("guides/archivecheck-vs-waybacktweets/", "Article"),
    ("guides/archivecheck-vs-social-catfish/", "Article"),
    ("guides/changelog-v1-2-to-v1-5/", "Article"),
    ("guides/what-the-archive-cant-tell-you/", "Article"),
    ("guides/journalist-deleted-claim/", "Article"),
    ("guides/brand-monitoring-deleted-posts/", "Article"),
]

# CLI bleed: any of these strings on a public page is a failure.
# ("click" contains "cli" — that is why this list is word-level, not
# a substring match on "cli".)
CLI_BLEED = (
    "pip install",
    "pipx",
    "command line",
    "wayback-social archive",
    "wayback-social find",
    "wayback-social batch",
    "wayback-social diff",
    "wayback-social licence",
    "$ wayback-social",
)


@pytest.mark.parametrize("path,ld_type", GUIDES)
def test_guide_page_meta(page, path, ld_type):
    resp = page.goto(BASE_URL + "/" + path, wait_until="domcontentloaded")
    assert resp is not None and resp.status == 200, f"{path} -> {resp}"

    title = page.title()
    assert 30 <= len(title) <= 70, f"{path}: title {len(title)} chars: {title!r}"

    desc = page.locator('meta[name="description"]').first.get_attribute("content") or ""
    assert 50 <= len(desc) <= 160, f"{path}: description {len(desc)} chars"

    for prop in ("og:title", "og:description", "og:url", "og:type"):
        el = page.locator(f'meta[property="{prop}"]').first
        assert el.count() == 1 and el.get_attribute("content"), f"{path}: {prop} missing"

    card = page.locator('meta[name="twitter:card"]').first
    assert card.count() == 1 and card.get_attribute("content"), f"{path}: twitter:card missing"

    canon = page.locator('link[rel="canonical"]').first
    assert canon.count() == 1 and canon.get_attribute("href"), f"{path}: canonical missing"

    ld_raw = page.locator('script[type="application/ld+json"]').first.inner_text()
    data = json.loads(ld_raw)
    assert data.get("@type") == ld_type, f"{path}: JSON-LD @type {data.get('@type')!r}"
    label = data.get("headline") or data.get("name")
    assert label, f"{path}: JSON-LD has no headline/name"

    body = page.locator("body").inner_text()
    lowered = body.lower()
    for needle in CLI_BLEED:
        assert needle not in lowered, f"{path}: CLI bleed {needle!r}"
    assert "Found ≠ guilty" in body, f"{path}: honest-limits line missing"
    assert "Last updated 27 November 2026" in body, f"{path}: last-updated line missing"


@pytest.mark.parametrize("path,ld_type", GUIDES)
def test_guide_internal_links_resolve(page, path, ld_type):
    page.goto(BASE_URL + "/" + path, wait_until="domcontentloaded")
    hrefs = page.locator("a[href]").evaluate_all(
        "els => els.map(e => e.getAttribute('href'))"
    )
    seen = set()
    for href in hrefs:
        if not href or href.startswith(("http", "mailto:", "#")):
            continue
        url = urljoin(page.url, href)
        if url in seen:
            continue
        seen.add(url)
        resp = page.request.get(url)
        assert resp.status == 200, f"{path}: link {href} -> {url} -> {resp.status}"
    assert seen, f"{path}: no internal links found"


def test_footer_guides_links(page):
    for path in ("/", "/dashboard.html"):
        page.goto(BASE_URL + path, wait_until="domcontentloaded")
        link = page.locator('nav.footer-links').get_by_role('link', name='Guides', exact=True)
        assert link.count() == 1
        assert link.get_attribute('href') == '/guides/'
        assert page.request.get(urljoin(page.url, link.get_attribute('href'))).status == 200


@pytest.mark.parametrize('width', [320, 390, 1280])
def test_guide_topics_keyboard_navigation(page, width):
    page.set_viewport_size({'width': width, 'height': 844})
    page.goto(BASE_URL + '/guides/', wait_until='domcontentloaded')
    topics = page.locator('.guide-topics a')
    assert topics.count() == 4
    for link in topics.all():
        box = link.bounding_box()
        assert box['width'] >= 44 and box['height'] >= 44
        target = link.get_attribute('href')
        link.focus()
        link.press('Enter')
        assert page.url.endswith(target)
        assert page.locator(target).is_visible()
        page.wait_for_function("id => { const el = document.querySelector(id); const nav = document.querySelector('.topnav'); const top = el.getBoundingClientRect().top; return top >= Math.max(0, nav.getBoundingClientRect().bottom) - 1 && top < innerHeight; }", arg=target)


def test_sitemap_lists_guides(page):
    resp = page.request.get(BASE_URL + "/sitemap.xml")
    assert resp.status == 200
    text = resp.text()
    for slug in ("guides/", "find-deleted-tweets", "catfish-check-5-minutes",
                 "archivecheck-vs-waybacktweets", "changelog-v1-2-to-v1-5"):
        assert slug in text, f"sitemap missing {slug}"


@pytest.mark.parametrize('path,_', GUIDES[1:])
@pytest.mark.parametrize('width', [320, 1280])
@pytest.mark.parametrize('reduced', [False, True])
def test_article_contents_matches_headings_and_keyboard(page, path, _, width, reduced):
    page.set_viewport_size({'width': width, 'height': 844})
    page.emulate_media(reduced_motion='reduce' if reduced else 'no-preference')
    page.goto(BASE_URL + '/' + path, wait_until='domcontentloaded')
    contents = page.locator('.guide-contents')
    if contents.get_attribute('open') is None:
        summary = contents.locator('summary')
        summary.focus()
        summary.press('Enter')
    links = contents.locator('a')
    headings = page.locator('main section h2')
    assert links.count() == headings.count()
    assert links.all_text_contents() == headings.all_text_contents()
    for index in (0, links.count() - 1):
        link = links.nth(index)
        target = link.get_attribute('href')
        link.focus()
        link.press('Enter')
        assert page.url.endswith(target)
        try:
            page.wait_for_function("id => { const top = document.querySelector(id).getBoundingClientRect().top; const nav = document.querySelector('.topnav').getBoundingClientRect().bottom; return top >= Math.max(0, nav) - 1 && top < innerHeight; }", arg=target, timeout=3000)
        except Exception:
            detail = page.evaluate("id => ({top: document.querySelector(id).getBoundingClientRect().top, nav: document.querySelector('.topnav').getBoundingClientRect().bottom, height: innerHeight, scroll: scrollY, open: document.querySelector('.guide-contents').open})", target)
            raise AssertionError(f"Article target not in viewport: {target} {detail}")
    assert page.locator('.guide-back').get_attribute('href') == '../'
