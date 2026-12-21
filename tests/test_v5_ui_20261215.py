"""v5 verifier fixes (2026-12-15): mockups + site stay in lockstep.

sev2: admin seats cap, 320 overflow guards, pricing toggle third
option hidden, dashboard table hint, coverage naming 8/14, compact
signed-in account entry. sev1: chart axis, featured badge overlap,
duplicate sample CTA, sample-row doc count.
"""
import pathlib, re
ROOT = pathlib.Path(__file__).resolve().parents[1]
MOCK = (ROOT / "docs/ui-mockups-20261215-v5/mockups.html").read_text()
WEB = ROOT / "web"

def test_mockup_admin_uncapped():
    assert "5 (Studio)" not in MOCK
    assert '<b>Seats</b><span style="float:right">Unlimited</span>' in MOCK

def test_mockup_coverage_names_all_14():
    for name in ["X","Instagram","Facebook","TikTok","YouTube","Reddit",
                 "LinkedIn","Threads","Bluesky","Mastodon","Pinterest",
                 "Tumblr","Twitch","Medium"]:
        assert f"<td>{name}</td>" in MOCK, name
    assert "6 more networks answered" not in MOCK
    assert MOCK.count("Didn't answer") >= 3  # partial != zero

def test_mockup_toggle_table_hint_compact_bar():
    assert "pricing-toggle" in MOCK and "One-time packs" in MOCK
    assert "Swipe table sideways to see Deleted" in MOCK
    assert MOCK.count("compactbar") >= 3  # css + dashboard + results
    assert "overflow-wrap:break-word" in MOCK  # 320 guard

def test_mockup_sev1s():
    assert "y-axis" in MOCK and "Dec 1" in MOCK  # chart axis labels
    assert "top:-12px" not in MOCK  # badge no longer overlaps border
    assert "See a sample report" not in MOCK and MOCK.count("See full sample report") == 1
    trace = (ROOT / "docs/ui-mockups-20261215-v5/RESEARCH-TRACE.md").read_text()
    assert "(4 rows)" in trace and "(5 rows)" not in trace

def test_mockup_no_upstream_names():
    for bad in ["wayback","archive.org","arquivo","ghostarchive",
                "common crawl","memgator","xarchive"]:
        assert bad not in MOCK.lower(), bad

def test_site_v5_wiring():
    for page in ["index.html","pricing.html","dashboard.html","sample.html",
                 "research.html","trust.html","terms.html","privacy.html","404.html"]:
        html = (WEB / page).read_text()
        assert "v5.css?v=20261221a" in html, page
        assert "v5-ui.js?v=20261221a" in html, page
        nav = html.split("</nav>")[0]
        if page == "index.html":
            # John's homepage image (2026-12-21): Log in + Upgrade top.
            assert "Log in" in nav and "Upgrade" in nav, page
        else:
            assert "Get started" in nav, page  # sign-up top
    css = (WEB / "v5.css").read_text()
    assert ".period-toggle button{flex:1 1 0" in css  # all 3 visible
    assert ".v5-swipe" in css and "position:sticky" in css
    assert 'html[data-auth-state="signed-in"] .v5-compact-account' in css
    js = (WEB / "v5-ui.js").read_text()
    assert "Swipe table sideways" in js and "v5-compact-account" in js

def test_site_pricing_toggle_labels():
    html = (WEB / "pricing.html").read_text()
    for label in ["Monthly", "Annual — 2 months free", "One-time packs"]:
        assert label in html, label

def test_site_admin_seats_uncapped():
    html = (WEB / "dashboard.html").read_text()
    assert 'seatCaps = { seats: "Unlimited" }' in html
    assert '"Admin · Unlimited"' in html
    assert "Admin access: Studio" not in html
    assert "Admin access · Studio" not in html

def test_site_chart_axis_and_coverage():
    js = (WEB / "dashboard-ui.js").read_text()
    assert "y-axis 0–" in js
    modes = (WEB / "modes.js").read_text()
    # per-network stats name every searched network; failed != 0
    assert "NETWORKS[p.net].name" in modes and "(didn't answer)" in modes

def test_small_files():
    for f in ["v5.css", "v5-ui.js"]:
        assert len((WEB / f).read_text().splitlines()) <= 300, f
