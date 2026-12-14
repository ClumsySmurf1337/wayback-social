"""UI gap regressions: tabs a11y, progressbar, table scope,
flatpickr theming, per-brand og/favicon, staging brand preview."""
from __future__ import annotations

import json
import re
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
PAGES = sorted(p for p in WEB.rglob("*.html") if p.name != "nav.html")


def test_search_and_research_tabs_complete_pattern():
    index = (WEB / "index.html").read_text()
    for name in ("handle", "url", "keyword"):
        assert f'id="stab-{name}"' in index
        assert f'aria-controls="tab-{name}"' in index
        assert f'id="tab-{name}" role="tabpanel" aria-labelledby="stab-{name}"' in index
    assert 'id="stab-handle" aria-selected="true" data-search-tab="handle" aria-controls="tab-handle" tabindex="0"' in index
    research = (WEB / "research.html").read_text()
    assert 'role="tablist" aria-label="Research tools"' in research
    for name in ("batch", "diff", "citations"):
        assert f'id="osint-tab-{name}"' in research
        assert f'aria-controls="osint-panel-{name}"' in research
        assert f'id="osint-panel-{name}" role="tabpanel" aria-labelledby="osint-tab-{name}"' in research
    js = (WEB / "results-tabs.js").read_text()
    assert "nextTabIndex" in js and "ArrowRight" in js and "tabIndex" in js
    assert "ArrowRight" in (WEB / "batch.js").read_text()


def test_progressbars_have_role_and_live_value():
    assert 'id="job-bar" role="progressbar"' in (WEB / "index.html").read_text()
    research = (WEB / "research.html").read_text()
    assert 'id="batch-bar" role="progressbar"' in research
    assert 'id="diff-bar" role="progressbar"' in research
    job = (WEB / "search-job.js").read_text()
    for needle in ("aria-valuemin", "aria-valuemax", "aria-valuenow",
                   "aria-valuetext"):
        assert needle in job


def test_all_table_headers_scoped():
    for p in PAGES:
        for th in re.findall(r"<th\b[^>]*>", p.read_text()):
            assert 'scope="' in th, f"{p}: unscoped {th}"
    for name in ("batch.js", "evidence-pack.js", "modes.js"):
        assert "<th>" not in (WEB / name).read_text(), name
    assert '<th scope="row">' in (WEB / "pricing-ui.js").read_text()


def test_flatpickr_not_forced_dark():
    assert "flatpickr/dark.css" not in (WEB / "index.html").read_text()
    css = (WEB / "site.css").read_text()
    for needle in (".flatpickr-monthDropdown-months",
                   ".flatpickr-day.flatpickr-disabled",
                   ".flatpickr-prev-month:hover svg",
                   "var(--card)", "var(--brand)"):
        assert needle in css


def test_per_brand_assets_exist_and_are_referenced():
    brands = json.loads((WEB / "brands.json").read_text())["brands"]
    for key, brand in brands.items():
        svg = WEB / f"favicon-{key}.svg"
        assert svg.is_file() and brand["theme"]["accent"] in svg.read_text()
        png = (WEB / f"og-{key}.png").read_bytes()
        assert png[:8] == b"\x89PNG\r\n\x1a\n"
        width, height = struct.unpack(">II", png[16:24])
        assert (width, height) == (1200, 630), key
        assert brand["favicon"] == f"/favicon-{key}.svg"
        assert brand["ogImage"].endswith(f"/og-{key}.png")
    for p in PAGES:
        assert 'type="image/svg+xml" href="/favicon-apex.svg"' in p.read_text(), p


def test_staging_brand_preview_is_staging_only():
    js = (WEB / "branding.js").read_text()
    assert "mountBrandPreview" in js and "brand-preview-select" in js
    assert "isStagingHost" in js and "deletedproof\\.pages\\.dev" in js
    assert "persistBrandPreview" in js
    assert ".brand-preview" in (WEB / "site.css").read_text()
