"""Offline tests for scripts/seo_weekly_report.py.

The pure helpers (parse_sitemap, render_report, discover_guide_pages)
need no network; the CLI tests monkeypatch the imported seo_check
functions so main() also runs fully offline.
"""
from __future__ import annotations

import importlib.util
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
_spec = importlib.util.spec_from_file_location(
    "seo_weekly_report", ROOT / "scripts" / "seo_weekly_report.py")
seo_weekly = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(seo_weekly)

SITEMAP = """<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.com/</loc><lastmod>2026-12-11</lastmod></url>
  <url><loc>https://example.com/guides/a/</loc>
       <lastmod>2026-11-01T10:30:00+00:00</lastmod></url>
  <url><loc>https://example.com/pricing</loc></url>
</urlset>
"""


def test_parse_sitemap_namespaced():
    assert seo_weekly.parse_sitemap(SITEMAP) == [
        {"loc": "https://example.com/", "lastmod": "2026-12-11"},
        {"loc": "https://example.com/guides/a/",
         "lastmod": "2026-11-01T10:30:00+00:00"},
        {"loc": "https://example.com/pricing", "lastmod": None},
    ]


def test_parse_sitemap_no_namespace_and_bytes():
    xml = b"<urlset><url><loc>https://example.com/</loc></url></urlset>"
    assert seo_weekly.parse_sitemap(xml) == [
        {"loc": "https://example.com/", "lastmod": None}]


def test_parse_sitemap_skips_missing_loc_and_handles_garbage():
    xml = ("<urlset><url><lastmod>2026-01-01</lastmod></url>"
           "<url><loc>  https://example.com/x  </loc></url></urlset>")
    assert seo_weekly.parse_sitemap(xml) == [
        {"loc": "https://example.com/x", "lastmod": None}]
    assert seo_weekly.parse_sitemap("") == []
    assert seo_weekly.parse_sitemap("not xml at all") == []
    assert seo_weekly.parse_sitemap("<urlset><url>") == []


def _report(report_date=date(2026, 12, 12), entries=None, results=None):
    return seo_weekly.render_report(
        report_date,
        "https://deletedproof.northforgelabs.dev",
        results if results is not None else [
            ("homepage reachable (200)", True, "HTTP 200"),
            ("sitemap.xml reachable + valid", False, "HTTP 404"),
        ],
        entries if entries is not None
        else seo_weekly.parse_sitemap(SITEMAP),
        ["guides/find-deleted-tweets/", "guides/catfish-check-5-minutes/"],
    )


def test_render_report_header_summary_and_table():
    report = _report()
    assert "# Weekly SEO report — 2026-12-12" in report
    assert "- Date: 2026-12-12" in report
    assert "- Base: https://deletedproof.northforgelabs.dev" in report
    assert "1/2 passed, 1 failed" in report
    assert "| homepage reachable (200) | PASS | HTTP 200 |" in report
    assert "| sitemap.xml reachable + valid | FAIL | HTTP 404 |" in report


def test_render_report_sitemap_stats_fresh():
    report = _report()
    assert "- URL count: 3" in report
    assert "- Newest lastmod: 2026-12-11" in report
    assert "- Oldest lastmod: 2026-11-01" in report
    assert "Stale sitemap" not in report


def test_render_report_stale_warning_over_14_days():
    # Newest lastmod 2026-12-11 is 15 days before 2026-12-26.
    report = _report(report_date=date(2026, 12, 26))
    assert "⚠️ Stale sitemap" in report
    assert "15 days old" in report
    # Exactly 14 days is not stale yet.
    assert "Stale sitemap" not in _report(report_date=date(2026, 12, 25))


def test_render_report_no_lastmod_warns():
    report = _report(entries=[{"loc": "https://example.com/",
                               "lastmod": None}])
    assert "- URL count: 1" in report
    assert "- Newest lastmod: n/a" in report
    assert "⚠️ Stale sitemap: no lastmod dates found" in report
    assert "- URL count: 0" in _report(entries=[])


def test_render_report_guides_and_manual_checklist():
    report = _report()
    assert "- `guides/find-deleted-tweets/`" in report
    assert "- `guides/catfish-check-5-minutes/`" in report
    for needle in ("Google Search Console", "Bing Webmaster Tools",
                   "Cloudflare Web Analytics"):
        assert f"- [ ] " in report and needle in report


def test_render_report_escapes_table_pipes():
    report = _report(results=[("a | b", True, "x|y")], entries=[])
    assert "| a \\| b | PASS | x\\|y |" in report


def test_discover_guide_pages_from_disk(tmp_path):
    for name in ("beta", "alpha"):
        page = tmp_path / name / "index.html"
        page.parent.mkdir(parents=True)
        page.write_text("<html></html>")
    (tmp_path / "index.html").write_text("<html></html>")  # guides index
    (tmp_path / "empty").mkdir()
    assert seo_weekly.discover_guide_pages(tmp_path) == [
        "guides/alpha/", "guides/beta/"]


def test_discover_guide_pages_real_guides():
    pages = seo_weekly.discover_guide_pages()
    assert pages == sorted(pages)
    assert "guides/find-deleted-tweets/" in pages
    for page in pages:
        assert (ROOT / "web" / page / "index.html").is_file(), page


def _patch_network(monkeypatch, results, sitemap_status=200):
    seen = {}
    monkeypatch.setattr(seo_weekly, "discover_guide_pages",
                        lambda: ["guides/find-deleted-tweets/"])

    def fake_check(base):
        seen["base"] = base
        return results

    def fake_check_pages(base, pages):
        seen["pages"] = pages
        return [("/guides/find-deleted-tweets/: reachable (200)",
                 True, "HTTP 200")]

    monkeypatch.setattr(seo_weekly, "check", fake_check)
    monkeypatch.setattr(seo_weekly, "check_pages", fake_check_pages)
    monkeypatch.setattr(
        seo_weekly, "fetch",
        lambda url: (sitemap_status, SITEMAP if sitemap_status == 200 else ""))
    return seen


def test_cli_stdout_default_base_no_file(monkeypatch, capsys, tmp_path):
    seen = _patch_network(monkeypatch, [("homepage reachable (200)",
                                         True, "HTTP 200")])
    monkeypatch.chdir(tmp_path)
    assert seo_weekly.main(["--stdout"]) == 0
    out = capsys.readouterr().out
    assert seen["base"] == "https://deletedproof.northforgelabs.dev"
    assert seen["pages"] == ["guides/find-deleted-tweets/"]
    assert "# Weekly SEO report" in out
    assert "- URL count: 3" in out
    assert list(tmp_path.iterdir()) == []  # --stdout alone writes nothing


def test_cli_out_writes_report_and_fails_on_failed_check(
        monkeypatch, tmp_path):
    _patch_network(monkeypatch, [("homepage reachable (200)",
                                 False, "HTTP 500")])
    out_path = tmp_path / "nested" / "report.md"
    assert seo_weekly.main(["--base", "http://localhost:8000/",
                            "--out", str(out_path)]) == 1
    report = out_path.read_text()
    assert "- Base: http://localhost:8000" in report
    assert "| homepage reachable (200) | FAIL | HTTP 500 |" in report
    assert "- `guides/find-deleted-tweets/`" in report


def test_cli_default_out_path_under_docs(monkeypatch, tmp_path):
    _patch_network(monkeypatch, [("homepage reachable (200)",
                                 True, "HTTP 200")])
    monkeypatch.setattr(seo_weekly, "ROOT", tmp_path)
    assert seo_weekly.main([]) == 0
    expected = (tmp_path / "docs"
                / f"seo-report-{date.today().isoformat()}.md")
    assert expected.is_file()
    assert "# Weekly SEO report" in expected.read_text()
