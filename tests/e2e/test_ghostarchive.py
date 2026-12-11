"""E2E: Ghostarchive as a web source (issue #8 follow-up, Track L) —
every search runs ALL archives and merges the results
(auto-search-all, 2026-11-27 layout split). There is no source
picker on the homepage any more; the only per-source control is the
filter on the research page, which narrows the rows the tools
there see.

Runs against the local dev server (scripts/dev-server.mjs, real
middleware + real /api/ghostarchive Function) with MOCKED CDX and
mocked Ghostarchive answers — the point here is the UI, the source
labels, the merge/dedup and the per-network gate, not
Ghostarchive's uptime. The proxy itself is covered by
functions/api/ghostarchive.test.mjs; the search wiring by
web/ghostarchive.test.js.
"""
import json

import pytest

from conftest import DEV_BASE, dev_server, page  # noqa: F401

HEADER = ["urlkey", "timestamp", "original", "mimetype",
          "statuscode", "digest", "length"]

# Wayback rows for X / jack.
X_ROWS = [
    ["com,twitter)/jack/status/20", "20210101000000",
     "https://twitter.com/jack/status/20", "text/html", "200", "A", "1"],
    ["com,twitter)/jack/status/21", "20220101000000",
     "https://twitter.com/jack/status/21", "text/html", "200", "B", "1"],
]
# Ghostarchive rows: status/20 is the SAME capture (same timestamp +
# URL) as the Wayback row — "All archives" must dedupe it to one
# row, Wayback winning the tie; status/22 is Ghostarchive-only.
# The 8th column is the /archive/<id> id.
GHOST_ROWS = [
    ["", "20210101000000",
     "https://twitter.com/jack/status/20", "", "", "", "", "AJzyo"],
    ["", "20220102000000",
     "https://twitter.com/jack/status/22", "", "", "", "", "Zpgdp"],
]


def mock_cdx(page):
    def fulfill(route):
        route.fulfill(status=200, content_type="application/json",
                      body=json.dumps([HEADER] + X_ROWS))
    page.route("**/api/cdx*", fulfill)


def mock_ghostarchive(page, fail=False):
    def fulfill(route):
        if fail:
            route.fulfill(status=500, content_type="application/json",
                          body=json.dumps(
                              {"error": "Ghostarchive answered HTTP 500"}))
            return
        route.fulfill(status=200, content_type="application/json",
                      body=json.dumps([HEADER] + GHOST_ROWS))
    page.route("**/api/ghostarchive*", fulfill)


def mock_arquivo_empty(page):
    """Arquivo.pt answers empty (header-only) — in "All archives"
    it runs too, but must not contribute rows to the Ghostarchive
    merge test (its own merge is test_arquivo.py). The goto forces
    ?arquivo=proxy so the step uses the mocked proxy URL instead of
    calling arquivo.pt directly (unreachable from this browser)."""
    def fulfill(route):
        route.fulfill(status=200, content_type="application/json",
                      body=json.dumps([HEADER]))
    page.route("**/api/arquivo*", fulfill)


def mock_commoncrawl_empty(page):
    """Common Crawl answers empty (header-only) — same reason as
    mock_arquivo_empty (its own merge is test_commoncrawl.py)."""
    def fulfill(route):
        route.fulfill(status=200, content_type="application/json",
                      body=json.dumps([HEADER]))
    page.route("**/api/commoncrawl*", fulfill)


def goto(page):
    # Force the Arquivo.pt proxy too (?arquivo=proxy): without it
    # the Arquivo.pt step calls arquivo.pt directly, which this
    # browser cannot reach — the step would hang on its 120s stall
    # bound and the test would time out.
    page.goto(DEV_BASE + "&arquivo=proxy", wait_until="domcontentloaded")
    page.wait_for_selector("#go", timeout=15_000)
    return page


def run_search(page, expect):
    page.click("#go")
    page.wait_for_function(
        "document.getElementById('status').innerText.includes(%s)" % json.dumps(expect),
        timeout=60_000)
    return page.locator("#status").inner_text()


def test_merged_search_includes_ghostarchive_rows(page, dev_server):
    mock_cdx(page)
    mock_ghostarchive(page)
    mock_arquivo_empty(page)
    mock_commoncrawl_empty(page)
    goto(page)
    # No picker: the default search runs all archives and merges.
    status = run_search(page, "Found 3 capture(s)")
    assert "Ghostarchive: 1" in status
    rows = page.locator("#results tbody tr")
    assert rows.count() == 3
    for i in range(3):
        cells = rows.nth(i).locator("td")
        assert cells.nth(4).inner_text() in ("Wayback", "Ghostarchive")
    # The Ghostarchive-only capture links to ghostarchive.org.
    hrefs = [rows.nth(i).locator("td").nth(2).locator("a").get_attribute("href")
             for i in range(3)]
    assert "ghostarchive.org/archive/Zpgdp" in hrefs[2]


def test_all_archives_merges_and_dedups(page, dev_server):
    mock_cdx(page)
    mock_ghostarchive(page)
    mock_arquivo_empty(page)
    mock_commoncrawl_empty(page)
    goto(page)
    status = run_search(page, "Found 3 capture(s)")
    assert "Wayback: 2" in status and "Ghostarchive: 1" in status
    rows = page.locator("#results tbody tr")
    assert rows.count() == 3
    sources = [rows.nth(i).locator("td").nth(4).inner_text()
               for i in range(3)]
    # The shared capture (status/20) is labelled Wayback; the
    # Ghostarchive-only capture (status/22) is labelled Ghostarchive.
    assert sources == ["Wayback", "Wayback", "Ghostarchive"]
    hrefs = [rows.nth(i).locator("td").nth(2).locator("a").get_attribute("href")
             for i in range(3)]
    assert "web.archive.org" in hrefs[0]
    assert "ghostarchive.org/archive/Zpgdp" in hrefs[2]


def test_one_source_failing_leaves_the_other(page, dev_server):
    mock_cdx(page)
    mock_ghostarchive(page, fail=True)
    mock_arquivo_empty(page)
    mock_commoncrawl_empty(page)
    goto(page)
    status = run_search(page, "Found 2 capture(s)")
    assert "Ghostarchive didn't answer" in status
    assert page.locator("#results tbody tr").count() == 2


def test_ghostarchive_skipped_for_unsupported_network(page, dev_server):
    """Ghostarchive has no per-handle listing for Instagram: the
    merged search degrades gracefully — Wayback results plus an
    honest note, not a hard error and no empty table."""
    mock_cdx(page)
    mock_ghostarchive(page)
    mock_arquivo_empty(page)
    mock_commoncrawl_empty(page)
    goto(page)
    page.select_option("#network", "instagram")
    status = run_search(page, "Found 2 capture(s)")
    assert "Ghostarchive has no per-handle listing for Instagram" in status
    rows = page.locator("#results tbody tr")
    assert rows.count() == 2
    assert all(rows.nth(i).locator("td").nth(4).inner_text() == "Wayback"
               for i in range(2))


def test_research_page_source_filter(page, dev_server):
    """The per-source filter lives on the research page only: all
    archives by default, one archive as an advanced override."""
    from conftest import goto_research
    goto_research(page)
    assert page.locator("#source").count() == 1
    assert page.locator("#source option").count() == 5
    assert page.locator("#source").input_value() == "all"
    assert "This filter only narrows the rows the tools below use" in \
        page.locator(".research-filter").inner_text()
