"""Homepage checks against the approved focused-search direction."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INDEX = (ROOT / "web/index.html").read_text()
AUTH_UI = (ROOT / "web/auth-ui.js").read_text()


def test_home_header_uses_approved_public_navigation():
    nav = INDEX.split("</nav>", 1)[0]
    for label in ("Archive<span>Check</span>", "Search", "Pricing", "Guides",
                  "Trust &amp; safety", "Log in", "Upgrade"):
        assert label in nav, label
    assert 'href="/pricing.html">Upgrade</a>' in nav
    assert "Research tools" not in nav


def test_public_home_contains_one_limited_search_flow():
    assert INDEX.count('id="search"') == 1
    for control in ('id="network"', 'id="handle"', 'id="broad"',
                    'id="limit"', 'id="go">Search archive</button>',
                    'id="status"', 'id="results"'):
        assert control in INDEX, control
    assert "Free search" in INDEX and "10 captures/search" in INDEX
    assert 'href="/dashboard.html#search">Open the full search workspace</a>' in INDEX


def test_home_omits_dashboard_only_content_and_staging_chrome():
    for content in ("proof-card", "home-features", "pricing-teaser",
                    "Your plan follows you", "Brand preview (staging)",
                    'id="brand-preview"'):
        assert content not in INDEX, content


def test_upgrade_action_keeps_its_label_and_routes_to_pricing():
    assert 'signup.textContent = "Upgrade"' in AUTH_UI
    assert 'signup.setAttribute("href", "/pricing.html")' in AUTH_UI


def test_home_results_have_clear_column_labels():
    thead = INDEX.split('id="results"', 1)[1].split("</thead>", 1)[0]
    for label in ("Archived", "Post", "Archived snapshot", "Status"):
        assert f">{label}<" in thead
    assert ">Source<" not in thead
