import pathlib,re
WEB=pathlib.Path(__file__).parent.parent/"web"
def test_no_inline_styles_top_level():
    bad=[p.name for p in WEB.glob("*.html") if 'style="' in p.read_text()]
    assert bad==[]
def test_component_tokens():
    css=(WEB/"site.css").read_text()
    for x in ["--space-4","--control-h",".meta-row",".table-wrap",".btn-block","a.btn",".card-raised"]:
        assert x in css
def test_mobile_signin_visible():
    assert ".nav-signin{display:none}" not in (WEB/"site.css").read_text()
def test_redesign_v2_calm_density():
    css=(WEB/"site.css").read_text()
    assert "clamp(28px,4vw,40px)" in css
    assert ".nav-links{order:3" in css  # mobile scroll strip, no wrap pile
    assert ".stats{display:grid" in css
    dash=(WEB/"dashboard.html").read_text()
    assert "(localStorage)" not in dash and "<h1>Dashboard</h1>" in dash
