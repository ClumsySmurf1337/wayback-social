"""Preview verifier sev2/sev1 fixes (VERIFY-PREVIEW.md, 2026-12-15).

sev2-1 desktop top header sign-up, sev2-2 home sample beside search,
sev2-3 all-networks default, sev2-4 staging pill overlap,
sev2-5 hiring/FCRA copy, sev2-6 sample overclaim, sev1-1 admin cap.
"""
import pathlib
ROOT = pathlib.Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
CSS = (WEB / "v5.css").read_text()
INDEX = (WEB / "index.html").read_text()

def test_desktop_top_header_signed_out():
    assert '@media(min-width:992px)' in CSS
    assert 'html:not([data-auth-state="signed-in"]):not([data-auth-hint="1"]) .app-shell-nav' in CSS
    assert "position:sticky;top:0;inset:auto;width:auto" in CSS  # not sidebar
    assert ".nav-signin{\n    margin:0 0 0 auto" in CSS  # auth top-right
    # signed-in sidebar untouched in site.css (v5 dashboard mockup)
    assert "body{padding-left:264px}" in (WEB / "site.css").read_text()

def test_home_sample_panel_beside_search():
    # John's homepage image (2026-12-21): proof panel replaces the old
    # sample-result panel beside search; illustrative label stays.
    assert 'class="home-main"' in INDEX
    assert 'home-sample' in INDEX and "What a result proves" in INDEX
    assert "Illustrative example — not a live result" in INDEX
    assert "See full sample report" in INDEX
    assert "grid-template-columns:minmax(0,7fr) minmax(0,5fr)" in CSS
    assert ".home-main>.home-sample{grid-column:2;grid-row:1" in CSS
    # panel after search in DOM: task first on compact
    assert INDEX.index('id="search"') < INDEX.index("home-sample")

def test_all_networks_default():
    assert 'id="broad" checked' in INDEX
    console = (WEB / "console.js").read_text()
    assert 'sel.value = "__all"' in console
    assert '"All 14 networks"' in console
    assert 'sel.value = "x";\n  sel.addEventListener' not in console
    presets = (WEB / "presets-ui.js").read_text()
    assert 'net.value = "__all"' in presets  # select+checkbox sync

def test_staging_pill_never_overlays():
    assert ".brand-preview{position:static" in CSS
    assert "position:fixed" not in CSS.split(".brand-preview{position:static")[1].split("}")[0]

def test_hiring_fcra_copy():
    pricing = (WEB / "pricing-ui.js").read_text()
    assert "hiring" not in pricing.lower()
    assert "catfish, brand, research" in pricing
    trust = (WEB / "trust.html").read_text()
    assert "not consumer reports" in trust  # prohibition stays

def test_sample_no_overclaim():
    sample = (WEB / "sample.html").read_text()
    assert "Exactly what a report looks like" not in sample
    assert "fully unlocked" not in sample.lower()
    assert "one verified capture in an illustrative layout, nothing invented" in sample

def test_admin_cap_label():
    dash = (WEB / "dashboard.html").read_text()
    assert 'isAdmin ? "captures per search — admin, not capped"' in dash
    assert '"Admin · Unlimited"' in dash  # sev3/admin intact
