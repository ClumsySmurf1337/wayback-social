"""CSP guard: web/_headers must allow every third-party host the frontend loads.

2026-11-27: script-src was 'self' only, which blocked the Clerk SDK
(web/auth-ui.js loads clerk-js from jsDelivr) and broke sign-in on the
preview deploy — the SDK file itself loads fine, the browser refused it
under CSP. This test pins the allowances so a future _headers edit can't
silently break sign-in, Turnstile, or analytics again. It also cross-checks
the loader URLs in the JS: if a loader host changes, this test fails until
the CSP is updated to match.
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HEADERS = ROOT / "web" / "_headers"


def _csp():
    text = HEADERS.read_text()
    m = re.search(r"Content-Security-Policy:\s*(.+)", text)
    assert m, "no Content-Security-Policy in web/_headers"
    directives = {}
    for part in m.group(1).split(";"):
        part = part.strip()
        if not part:
            continue
        name, *sources = part.split()
        directives[name] = set(sources)
    return directives


def test_csp_allows_clerk_sdk_script():
    csp = _csp()
    assert "https://cdn.jsdelivr.net" in csp["script-src"]


def test_csp_allows_turnstile_script_frame_and_api():
    csp = _csp()
    assert "https://challenges.cloudflare.com" in csp["script-src"]
    assert "https://challenges.cloudflare.com" in csp["frame-src"]
    assert "https://challenges.cloudflare.com" in csp["connect-src"]


def test_csp_allows_clerk_frontend_api():
    csp = _csp()
    assert "https://*.clerk.accounts.dev" in csp["connect-src"]
    # Production instance uses the custom Frontend API domain.
    assert "https://clerk.northforgelabs.dev" in csp["connect-src"]
    assert "https://clerk.northforgelabs.dev" in csp["frame-src"]


def test_csp_allows_clerk_host_scripts():
    # clerk.load() may fetch UI code from the Frontend API host.
    csp = _csp()
    assert "https://*.clerk.accounts.dev" in csp["script-src"]
    # Prod UI bundle (ui.browser.js) loads from clerk.northforgelabs.dev.
    assert "https://clerk.northforgelabs.dev" in csp["script-src"]


def test_csp_allows_clerk_protect_images_and_worker():
    # Clerk CSP guide: Protect hosts script/connect/frame, img.clerk.com
    # avatars/logos, blob worker. Missing Protect blocked sign-in fraud checks.
    csp = _csp()
    assert "https://*.protect.clerk.com" in csp["script-src"]
    assert "https://*.protect.clerk.com:*" in csp["connect-src"]
    assert "https://*.protect.clerk.com" in csp["frame-src"]
    assert "https://img.clerk.com" in csp["img-src"]
    assert csp["worker-src"] == {"'self'", "blob:"}


def test_csp_allows_analytics_beacon():
    csp = _csp()
    assert "https://static.cloudflareinsights.com" in csp["script-src"]
    assert "https://cloudflareinsights.com" in csp["connect-src"]


def test_csp_still_locks_down_framing_and_default():
    csp = _csp()
    assert csp["default-src"] == {"'self'"}
    assert csp["frame-ancestors"] == {"'none'"}


def test_csp_covers_every_loader_host_in_js():
    """Every https host a loader script fetches must be in the CSP."""
    csp = _csp()
    loaders = {
        "web/auth-ui.js": "script-src",  # Clerk SDK from jsDelivr
        "web/turnstile.js": "script-src",  # Turnstile api.js
        "web/analytics.js": "script-src",  # Web Analytics beacon
    }
    for rel, directive in loaders.items():
        src = (ROOT / rel).read_text()
        hosts = {f"https://{h}" for h in re.findall(r"https://([a-z0-9.*-]+)", src)}
        # Canonical redirect target (navigation, not a script load):
        # pages.dev alias sign-in buttons link to the real domain.
        hosts.discard("https://deletedproof.northforgelabs.dev")
        # Only the loader's own script host matters here (api hosts are
        # covered by the connect-src tests above).
        script_hosts = {h for h in hosts if h in csp["script-src"]}
        assert hosts <= csp["script-src"] | csp["connect-src"], (
            f"{rel} loads {sorted(hosts)} but CSP {directive} lacks one"
        )
        assert script_hosts, f"{rel}: no loader host found in CSP script-src"


def _header_rules():
    rules, current = {}, None
    for line in HEADERS.read_text().splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        if not line.startswith((" ", "\t")):
            current = line.strip()
            rules[current] = []
        elif current:
            rules[current].append(line.strip())
    return rules


def test_js_css_never_stale():
    """Unhashed assets revalidate every load (stale variant accents)."""
    rules = _header_rules()
    for pattern in ("/*.css", "/*.js"):
        assert "! Cache-Control" in rules[pattern], pattern
        assert "Cache-Control: public, max-age=0, must-revalidate" in rules[pattern]
    assert "Cache-Control: no-store" in rules["/config.js"]


# Bump together with every HTML ref when assets change:
# prod browser profiles kept serving stale JS/CSS despite max-age=0
# headers (2026-12-12: pre-UI branding.js, then pre-parallel
# modes.js/search-job.js), so ALL JS/CSS refs carry a version query.
ASSET_VERSION = "20261218a"


def test_core_asset_refs_are_versioned():
    """Every HTML JS/CSS ref carries ?v=ASSET_VERSION (no stale cache)."""
    seen = {}
    for page in sorted((ROOT / "web").rglob("*.html")):
        for ref in re.findall(r'(?:href|src)="([^"]+)"', page.read_text()):
            path = ref.split("?", 1)[0]
            if not path.endswith((".js", ".css")):
                continue
            name = path.rsplit("/", 1)[-1]
            seen[name] = seen.get(name, 0) + 1
            assert ref.endswith(f"{name}?v={ASSET_VERSION}"), (
                f"{page.relative_to(ROOT)}: unversioned/stale ref {ref!r}"
            )
    # The files whose staleness bit prod must stay covered.
    for name in ("site.css", "branding.js", "modes.js", "search-job.js"):
        assert seen.get(name), f"asset never referenced: {name}"
