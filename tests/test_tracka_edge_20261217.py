"""Track A bug hunt 2026-12-17: Python edge-case regressions."""
import io
import csv

import pytest

from wayback_social import archives, cdx, diff, export, live, networks
from wayback_social.parse import PostsParser


def test_query_many_all_errors_is_not_empty(monkeypatch):
    def boom(pattern, **kwargs):
        raise cdx.CdxError("timed out")

    monkeypatch.setattr(cdx, "query_cdx", boom)
    with pytest.raises(cdx.CdxError) as exc:
        cdx.query_many(["x.com/a/status/*"])
    assert not isinstance(exc.value, cdx.EmptyResultError)


def test_search_wayback_skips_header_row(monkeypatch):
    rows = [["urlkey", "timestamp", "original", "mimetype", "statuscode", "digest", "length"],
            ["k", "20200101000000", "https://x.com/a/status/1", "text/html", "200", "d", "1"]]
    monkeypatch.setattr(cdx, "query_many", lambda patterns, limit=10: (rows, None))
    out = archives.search_wayback("https://x.com/a/status/1")
    assert out["status"] == "ok"
    assert len(out["records"]) == 1
    assert out["records"][0]["original_post_url"] == "https://x.com/a/status/1"


def test_live_feed_error_is_not_complete(monkeypatch):
    monkeypatch.setattr(live, "_get_json", lambda url, params=None: (_ for _ in ()).throw(RuntimeError("down")))
    posts, complete = live.bluesky_author_feed("a.bsky.social", limit=100)
    assert posts == []
    assert complete is False
    posts, complete = live.mastodon_statuses("mastodon.social", "1", limit=100)
    assert posts == []
    assert complete is False


def test_fetch_cap_zero_fetches_nothing():
    rows = [["urlkey", "timestamp", "original", "mimetype", "statuscode", "digest", "length"],
            ["k", "20200101000000", "https://x.com/a/status/1", "text/html", "200", "d", "1"]]
    parser = PostsParser(rows, networks.get_network("x"), "a")
    records = parser.parse(fetch_text=True, fetch_cap=0)
    assert records[0]["available_post_text"] is None


def test_detect_network_uses_hostname_not_substring():
    assert networks.detect_network("https://evil.example/x.com/a/status/1") is None
    assert networks.detect_network("https://www.threads.com/@a/post/1").id == "threads"
    assert networks.detect_network("https://mobile.twitter.com/a/status/1").id == "x"


def test_export_csv_formula_and_html_scheme_safety(tmp_path):
    records = [{"original_post_url": "javascript:alert(1)",
                "archived_post_url": "https://example.com/x",
                "available_post_text": "=2+5"}]
    csv_path = tmp_path / "out.csv"
    export.save_csv(records, ["original_post_url", "available_post_text"], csv_path)
    rows = list(csv.reader(io.StringIO(csv_path.read_text())))
    assert rows[1][1].startswith("'=")
    html_path = tmp_path / "out.html"
    export.save_html(records, ["original_post_url", "archived_post_url"],
                     html_path, "x", "a")
    assert 'href="javascript:' not in html_path.read_text()


def test_diff_records_exception_becomes_unknown_row(monkeypatch):
    records = [{"post_id": "1", "original_post_url": "https://x.com/a/status/1",
                "archived_timestamp": "20200101000000", "network": "x",
                "identifier": "a", "archived_post_url": "https://example.com/1",
                "parsed_archived_timestamp": "2020-01-01 00:00:00",
                "available_post_text": "", "available_post_title": ""}]
    monkeypatch.setattr(diff, "classify_live",
                        lambda url, network_id="": (_ for _ in ()).throw(RuntimeError("boom")))
    rows, skipped = diff.diff_records(records, "x")
    assert skipped == 0
    assert len(rows) == 1
    assert rows[0]["live_verdict"] == "unknown"
