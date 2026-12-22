"""John 2026-12-14 data/logic batch: analytics legal-only, sample home
only, upgrade/date-lock free only, keyword no network, admin uncapped,
public UI never names archive sources."""
import pathlib, re
ROOT = pathlib.Path(__file__).resolve().parents[1]
def read(p): return (ROOT / p).read_text()

def test_analytics_legal_only():
    assert "What we track" not in read("web/dashboard.html")
    assert "Cloudflare Web Analytics" in read("web/privacy.html")
    assert "what analytics we track" in read("web/terms.html")

def test_sample_link_home_only():
    for page in (ROOT / "web").rglob("*.html"):
        if page.name in ("index.html", "sample.html"):
            continue
        assert "Sample report" not in page.read_text(), page
    assert "Sample report" in read("web/index.html")

def test_upgrade_and_date_lock_free_only():
    idx = read("web/index.html")
    assert 'id="upgrade-cta"' in idx and "hidden>Upgrade" in idx
    assert 'id="date-note" hidden' in idx
    dash = read("web/dashboard.html")
    assert 'id="dashboard-upgrade"' in dash and "hidden>Upgrade" in dash
    assert "upBtn.hidden = hasPlan" in dash
    assert "Back to search" not in dash

def test_keyword_no_network_required():
    api = read("functions/api/arquivo.js")
    assert "missing?handle" not in api
    console = read("web/console.js")
    assert "kwPanel" in console and "keyword needs no network/handle" in console
    assert 'id="keyword"' in read("web/index.html")

def test_admin_uncapped_display():
    assert "not capped" in read("web/dashboard.html") or "Unlimited" in read("web/dashboard.html")
    assert "evidence reports not capped" in read("web/dashboard-server.js")
    assert "uploads not capped" in read("web/packs-ui.js")
    assert "text fetches not capped" in read("web/credits-ui.js")
    assert "unlimited: !!owner.admin" in read("functions/api/packs-list.js")
    assert "admin" in read("functions/_lib/pack-auth.js")

def test_timing_copy_on_pricing():
    # #84 condensed: one timing line, same honest numbers.
    assert "Timing: a single-network search usually takes 20–120s" in read("web/pricing.html")
    assert "never notified" in read("web/pricing.html")

def test_public_errors_hide_sources():
    for f in ("functions/api/arquivo.js", "functions/api/cdx.js",
              "functions/api/ghostarchive.js", "functions/api/commoncrawl.js"):
        text = read(f)
        for name in ("Arquivo.pt", "Ghostarchive", "Common Crawl", "Wayback CDX"):
            # only in comments/code identifiers, never in a user message
            for line in text.splitlines():
                if name in line:
                    assert "message" not in line and "error" not in line.lower().split(name)[0][-30:], (f, line)
