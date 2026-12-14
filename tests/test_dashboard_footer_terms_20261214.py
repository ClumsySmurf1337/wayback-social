"""John 2026-12-14: blue band, stale dashboard footer/copy, header
Sign-in while signed in, Not-signed-in flash; + Terms/Privacy."""
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
WEB = ROOT / "web"


def read(p):
    return (ROOT / p).read_text()


def test_no_radial_glow_band_flat_bg():
    css = read("web/site.css")
    assert "radial-gradient" not in css
    assert "background:var(--bg)" in css
    assert "[hidden]{display:none !important}" in css


def test_no_stale_local_first_copy():
    for page in WEB.rglob("*.html"):
        text = page.read_text()
        assert "Local-first" not in text, page
        assert "history stays on your device" not in text.lower(), page
        assert "History stays on this device" not in text, page


def test_every_footer_brand_span_operator_legal():
    for page in WEB.rglob("*.html"):
        if page.name == "nav.html":
            continue
        text = page.read_text()
        assert "data-brand-footer" in text, page
        assert "Operated by Northforge Labs LLC" in text, page
        assert 'href="/terms.html"' in text, page
        assert 'href="/privacy.html"' in text, page


def test_footer_swapped_on_all_pages_client_and_server():
    assert 'querySelector("[data-brand-footer]")' in read("web/branding.js")
    mw = read("functions/_middleware.js")
    assert '.on("[data-brand-footer]", new SetText(brand.footer))' in mw
    assert '"/terms.html", "/terms", "/privacy.html", "/privacy"' in mw


def test_nav_signin_state_and_no_flash():
    assert "ws_auth_hint" in read("web/branding.js")
    assert "My account" in read("web/auth-ui.js")
    assert 'status: "loading"' in read("web/auth.js")
    dash = read("web/dashboard.html")
    assert "Checking your sign-in" in dash
    assert 'textContent = "Not signed in' not in dash


def test_terms_privacy_pages_and_sitemap():
    for name in ("terms.html", "privacy.html"):
        text = read(f"web/{name}")
        assert "Northforge Labs LLC" in text
        assert "sales@deletedproof.northforgelabs.dev" in text
        assert "not legal advice" in text
    terms = read("web/terms.html")
    for word in ("Stripe", "Clerk", "FCRA", "Refunds", "passes", "Credits"):
        assert word in terms, word
    privacy = read("web/privacy.html")
    for word in ("Resend", "Cloudflare", "never log searched handles", "deletion"):
        assert word in privacy, word
    sitemap = read("web/sitemap.xml")
    assert "https://deletedproof.northforgelabs.dev/terms" in sitemap
    assert "https://deletedproof.northforgelabs.dev/privacy" in sitemap


def test_one_consistent_footer_every_page():
    import re
    footers = set()
    for page in sorted((ROOT / "web").rglob("*.html")):
        text = page.read_text(encoding="utf-8")
        if "nav.html" in str(page):
            continue
        m = re.search(r'<footer class="site-footer">.*?</footer>', text, re.S)
        assert m, page
        assert 'class="footernav"' not in text, page
        footers.add(m.group(0))
    assert len(footers) == 1, footers
