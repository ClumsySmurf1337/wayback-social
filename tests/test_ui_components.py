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
