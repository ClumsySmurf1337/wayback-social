import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_static_assets_excluded_from_functions():
    routes = json.loads((ROOT / "web/_routes.json").read_text())
    assert routes["include"] == ["/*"]
    for ext in ("js", "css", "png", "svg", "ico"):
        assert f"/*.{ext}" in routes["exclude"]
    # API and HTML must still invoke Functions (middleware branding).
    assert not any(e.startswith("/api") for e in routes["exclude"])
    assert not any(e.endswith(".html") for e in routes["exclude"])


def test_config_endpoint_short_cache():
    src = (ROOT / "functions/api/config.js").read_text()
    assert "public, max-age=60" in src
