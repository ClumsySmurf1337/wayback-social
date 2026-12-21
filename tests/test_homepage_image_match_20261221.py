"""Homepage match to John's image (2026-12-21).

Nav Log in/Upgrade, exact H1/subcopy, search card + proof card +
4-feature strip; existing search IDs/functionality preserved.
One foundation: layout in v5.css scoped to the homepage body and
driven by --brand-* tokens, so subdomains swap brand/color only.
"""
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
INDEX = (ROOT / "web/index.html").read_text()
CSS = (ROOT / "web/v5.css").read_text()


def test_nav_matches_image():
    nav = INDEX.split("</nav>")[0]
    for label in ("Archive<span>Check</span>", "Search", "Pricing",
                  "Guides", "Trust &amp; safety", "Log in", "Upgrade"):
        assert label in nav, label
    assert 'href="/pricing.html">Upgrade</a>' in nav
    assert "Get started" not in nav


def test_hero_copy_matches_image():
    assert "<h1>What did they post — and what did they delete?</h1>" in INDEX
    assert "Check the archive before you trust the profile." in INDEX
    assert ("Search public web archives across 14 networks, merged into "
            "one dated list — including deleted posts. We don't host "
            "archived content; we help you find it.") in INDEX


def test_search_card_and_ids_preserved():
    for needle in ('id="search"', 'id="search-hero"', "Search the archive",
                   'id="stab-handle"', 'id="stab-url"', 'id="stab-keyword"',
                   "Keyword", "Pro", 'id="network"', 'id="handle"',
                   'id="broad" checked', "All networks", 'id="from"',
                   'id="to"', 'id="from-clear"', 'id="to-clear"',
                   'id="date-note"', "Advanced — limit", 'id="limit"',
                   'id="go">Search archive</button>', 'id="tier-badge"',
                   'id="upgrade-cta"', 'id="auth-area"', 'id="status"',
                   'id="results"', 'id="broad-results"'):
        assert needle in INDEX, needle


def test_turnstile_visible_in_search_card_and_no_source_column():
    # Widget + honest status sit in the search card under Search,
    # before #status/results (never after the footer).
    assert INDEX.index('id="go"') < INDEX.index('id="turnstile-wrap"') \
        < INDEX.index('id="turnstile-widget"') \
        < INDEX.index('id="turnstile-status"') < INDEX.index('id="status"')
    assert 'aria-live="polite"' in INDEX.split('id="turnstile-status"')[1][:120]
    # #83: Source column was the constant "ArchiveCheck" on every row.
    thead = INDEX.split('id="results"')[1].split("</thead>")[0]
    assert ">Source<" not in thead
    for col in ("Archived", "Post", "Archived snapshot", "Status"):
        assert f">{col}<" in thead, col


def test_proof_card_matches_image():
    for needle in ("What a result proves", "Saved capture", "Dec 20, 2024",
                   "@jack", "Deleted (not on the live profile)",
                   "Confirms the post existed",
                   "Shows deleted or removed posts",
                   "Provides evidence you can review",
                   "Illustrative example — not a live result"):
        assert needle in INDEX, needle


def test_feature_strip_matches_image():
    for needle in ("14 networks", "Search across 14 supported networks.",
                   "Dated captures", "Results are merged into one dated list.",
                   "Private &amp; safe",
                   "Public archived posts only. We don't host content.",
                   "Honest limits",
                   "Free: last 2 years · All-time range: Starter+."):
        assert needle in INDEX, needle
    assert INDEX.index('id="search"') < INDEX.index("proof-card") \
        < INDEX.index("home-features")


def test_below_sections_preserved():
    for needle in ("How it works", 'id="pricing-teaser"', 'id="account"',
                   "Pricing — free search, subscriptions from $9/mo"):
        assert needle in INDEX, needle


def test_layout_is_brand_token_driven():
    assert 'body[data-brand-page="full"]' in CSS
    assert "var(--brand-accent)" in CSS.split("Homepage match")[1]
    # No hard-coded apex blue in the homepage block.
    assert "#454cd0" not in CSS.split("Homepage match")[1]
