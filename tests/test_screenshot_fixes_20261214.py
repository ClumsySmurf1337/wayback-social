import pathlib
W=pathlib.Path(__file__).parent.parent/"web"
def r(p): return (W/p).read_text()
def test_analytics_only_privacy():
 assert "Analytics — what we track" not in r("dashboard.html")
 assert "never</b> track searched handles" in r("privacy.html")
def test_no_paid_plan_gated_on_any_plan():
 t=r("dashboard.html"); assert "hasPlan" in t and "passTier" in t and "admin" in t.lower()
def test_admin_not_capped_display():
 t=r("dashboard.html"); assert "Unlimited" in t and "admin access — not capped" in t
 assert 'pass.kind !== "admin_grant"' in t
 assert "uploads not capped" in r("packs-ui.js")
def test_no_back_to_search():
 for p in W.rglob("*.html"): assert "Back to search" not in p.read_text(), p
def test_sample_only_home():
 for p in W.rglob("*.html"):
  if p.name!="index.html": assert 'sample.html">Sample report' not in p.read_text(), p
 assert 'sample.html">Sample report' in r("index.html")
def test_upgrade_and_date_note_free_only():
 assert 'id="upgrade-cta"' in r("index.html") and "up.hidden = tier" in r("console.js")
 assert 'id="date-note" hidden' in r("index.html")
def test_timing_not_search_clutter():
 t=r("index.html"); assert t.count("20–120s")==1 and "pricing-teaser" in t.split("20–120s")[0][-2000:]
def test_keyword_no_network_handle_needed():
 assert "No network or handle needed" in r("index.html")
 assert "keyword-handle" in r("index.html")
 assert "Keyword search also needs a handle" not in r("console.js")
