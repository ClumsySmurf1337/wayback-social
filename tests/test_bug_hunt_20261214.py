from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
def read(p): return (ROOT/p).read_text()
def test_xss_escaping():
    assert "safeHref(orig)" in read("web/render-rows.js")
    assert "safeBroadHref(orig)" in read("web/modes.js")
    assert "esc(meta.id)" in read("web/research.js")
    assert "escH(h.network" in read("web/dashboard.html")
def test_empty_not_cached():
    for p in ("functions/api/arquivo.js","functions/api/ghostarchive.js","functions/api/commoncrawl.js"):
        assert "no-store" in read(p)
    assert 'mode === "cdx"' in read("functions/api/arquivo.js")
def test_auth_notify_transient():
    s=read("web/auth.js")
    assert "state.user.id === uid" in s
    assert "res.status === 401" in s
