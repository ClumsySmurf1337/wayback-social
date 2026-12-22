import pathlib
ROOT=pathlib.Path(__file__).resolve().parents[1]
def r(p): return (ROOT/p).read_text()
def test_aggregator_tagline_home_only():
    # John's homepage image subcopy (2026-12-21), home only.
    assert "Search public web archives across 14 networks" in r("web/index.html")
    for p in (ROOT/"web").rglob("*.html"):
        if p.name!="index.html": assert "Search public web archives across 14 networks" not in p.read_text(),p
def test_timing_and_analytics_placement():
    assert "20–120s" not in r("web/index.html") and "20–120s" in r("web/pricing.html")
    assert "Analytics is page views" not in r("web/trust.html")
    assert "Cloudflare Web Analytics" in r("web/privacy.html")
def test_plain_labels_no_caps_tier_user_copy():
    for f in ("web/dashboard.html","web/trust.html","web/privacy.html","web/terms.html"):
        t=r(f); assert "caps" not in t.split("<script")[0],f
    assert "Evidence target" not in r("web/dashboard.html")
    assert "Sign in to see cloud packs" not in r("web/dashboard.html")
