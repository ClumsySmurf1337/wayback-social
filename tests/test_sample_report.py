"""Sample report page (web/sample.html) — honesty gates.

The sample is a fully-unlocked, dated, static demo of the report
format built from the ONE verified capture already in the product
(the labelled sample row in web/modes.js: @jack status/20, archived
2006-03-21). These tests pin that it stays labelled as a sample
(never a live result), invents no captures or counts, names no
archive source in public copy, lists the real 14 networks and the
real evidence-pack contents, and is linked from the homepage hero
and the sitemap. No network.
"""
from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
SAMPLE = WEB / "sample.html"
HTML = SAMPLE.read_text() if SAMPLE.is_file() else ""

# Archive-source names must never appear in public copy (the index
# is presented as ArchiveCheck's own). Checked against the whole
# file, comments included, so a stray mention fails loudly.
SOURCE_NAMES = ("wayback", "arquivo", "ghostarchive", "common crawl",
                "commoncrawl", "archive.org", "memgator")


def test_sample_page_exists():
    assert SAMPLE.is_file()


def test_sample_is_labelled_dated_and_not_live():
    assert "Sample — NOT a live result" in HTML
    assert "not a live result" in HTML.lower()
    assert "No search was run to build it" in HTML
    assert 'datetime="2026-12-14"' in HTML
    assert "14 December 2026" in HTML
    assert "fully unlocked" not in HTML.lower()  # no overclaim (verifier sev2-6)
    assert "one verified capture in an illustrative layout" in HTML
    # Nothing blurred/locked: the locked-stack pattern is for real
    # results over a plan cap, never for the sample.
    assert "locked-stack" not in HTML
    assert "locked-rows" not in HTML


def test_only_the_verified_capture_is_shown():
    # The verified row, exactly as pinned in web/modes.js.
    modes = (WEB / "modes.js").read_text()
    assert '"20060321212430"' in modes
    assert "https://twitter.com/jack/status/20" in modes
    assert "20060321212430" in HTML
    assert "2006-03-21" in HTML
    assert "twitter.com/jack/status/20" in HTML
    # No other post is presented: every status/<id> on the page is 20.
    assert set(re.findall(r"status/(\d+)", HTML)) == {"20"}
    assert "one verified capture" in HTML.lower()
    assert "none are invented" in HTML
    # Honest status: not checked live, no deleted verdict claimed.
    assert "not checked live" in HTML
    assert "0</b>deleted verdicts claimed" in HTML


def test_no_archive_source_names_in_public_copy():
    low = HTML.lower()
    for name in SOURCE_NAMES:
        assert name not in low, name


def test_report_sections_present():
    for needle in ("Summary", "Timeline", "Networks a full report checks",
                   "Deleted, live, or unknown",
                   "What an evidence pack contains",
                   "Ethics and honest limits",
                   "Found ≠ guilty. Not found ≠ not real."):
        assert needle in HTML, needle


def test_all_14_networks_listed():
    console = (WEB / "console.js").read_text()
    block = console.split("const NETWORKS = {", 1)[1].split("};", 1)[0]
    names = re.findall(r'\{name:"([^"]+)"', block)
    assert len(names) == 14, names
    for name in names:
        assert name in HTML, name
    # The sample must not claim the other networks were checked.
    assert "did <b>not</b> run that check" in HTML


def test_evidence_pack_contents_match_product():
    pack = (WEB / "evidence-pack.js").read_text()
    files = re.search(r"PACK_FILES = \[([^\]]+)\]", pack).group(1)
    for name in re.findall(r'"([^"]+)"', files):
        assert name in HTML, name
    assert "sha256sum -c manifest.sha256" in HTML
    assert "triage, not court-ready" in HTML.lower()


def test_pricing_cta_and_search_cta():
    assert 'href="pricing.html"' in HTML
    assert 'href="index.html#search"' in HTML
    for price in ("$9/mo", "$19/mo", "$49/mo"):
        assert price in HTML, price


def test_linked_from_homepage_hero_and_sitemap():
    index = (WEB / "index.html").read_text()
    # John's homepage image (2026-12-21) has no sample button in the
    # hero; the link lives in the proof card + meta row, not just footer.
    assert 'href="sample.html"' in index.split("<footer", 1)[0]
    sitemap = (WEB / "sitemap.xml").read_text()
    assert "<loc>https://archivecheck.northforgelabs.dev/sample</loc>" in sitemap


def test_asset_versioning_matches_homepage():
    index = (WEB / "index.html").read_text()
    version = re.search(r"site\.css\?v=([0-9a-z]+)", index).group(1)
    for asset in ("site.css", "branding.js", "config.js", "analytics.js"):
        assert f"{asset}?v={version}" in HTML, asset
