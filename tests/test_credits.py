"""Text-fetch credits (issue #32): CLI client + command wiring.

No live network calls — requests.get/post are monkeypatched, CDX is
stubbed where the CLI runs. The server-side ledger rules live in
functions/api/credits-*.test.mjs; this file covers the CLI half plus
the cross-language constant sync checks (pricing.yaml / plans.py /
functions/_lib/credits.js must agree, or the spend math drifts).
"""
import re
import sys
from pathlib import Path

import pytest
import requests
from click.testing import CliRunner

from wayback_social import credits_client
from wayback_social.cli import main
from wayback_social.licence import make_key
from wayback_social.parse import PostsParser
from wayback_social.plans import PLAN_CAPS, TOPUP, fetch_text_cap

ROOT = Path(__file__).resolve().parent.parent
SECRET = "test-secret"
KEY = "DP2-STARTER-TESTKEY"


class FakeResp:
    def __init__(self, status=200, payload=None):
        self.status_code = status
        self._payload = payload or {}

    @property
    def ok(self):
        return 200 <= self.status_code < 300

    def json(self):
        return self._payload


# --- client: balance ----------------------------------------------------

def test_get_balance_ok(monkeypatch):
    monkeypatch.setattr(
        credits_client.requests, "get",
        lambda url, params=None, timeout=None: FakeResp(200, {"balance": 500, "email": "a@b.c"}))
    ok, data = credits_client.get_balance(KEY)
    assert ok and data["balance"] == 500


def test_get_balance_404_is_not_ok(monkeypatch):
    monkeypatch.setattr(
        credits_client.requests, "get",
        lambda url, params=None, timeout=None: FakeResp(404, {"error": "no D1 row"}))
    ok, reason = credits_client.get_balance(KEY)
    assert not ok and "no server record" in reason


def test_get_balance_network_error_is_not_ok(monkeypatch):
    def boom(*a, **k):
        raise requests.ConnectionError("dns down")
    monkeypatch.setattr(credits_client.requests, "get", boom)
    ok, reason = credits_client.get_balance(KEY)
    assert not ok and "could not reach" in reason


# --- client: spend ------------------------------------------------------

def test_report_spend_no_excess_makes_no_call(monkeypatch):
    def boom(*a, **k):
        raise AssertionError("no POST should happen inside the cap")
    monkeypatch.setattr(credits_client.requests, "post", boom)
    assert credits_client.report_spend(KEY, 3, 5, "run-1") is None


def test_report_spend_posts_excess(monkeypatch):
    seen = {}

    def fake_post(url, json=None, timeout=None):
        seen.update(json)
        return FakeResp(200, {"debited": 3, "balance": 497, "shortfall": 0})
    monkeypatch.setattr(credits_client.requests, "post", fake_post)
    msg = credits_client.report_spend(KEY, 8, 5, "run-1")
    assert seen == {"key": KEY, "fetched": 8, "idempotency_key": "run-1"}
    assert msg == "Spent 3 text-fetch credit(s); balance 497."


def test_report_spend_duplicate_is_honest(monkeypatch):
    monkeypatch.setattr(
        credits_client.requests, "post",
        lambda url, json=None, timeout=None: FakeResp(200, {"duplicate": True, "debited": 0, "balance": 497}))
    msg = credits_client.report_spend(KEY, 8, 5, "run-1")
    assert "already recorded" in msg and "no second debit" in msg


def test_report_spend_shortfall_reported(monkeypatch):
    monkeypatch.setattr(
        credits_client.requests, "post",
        lambda url, json=None, timeout=None: FakeResp(200, {"debited": 2, "balance": 0, "shortfall": 1}))
    msg = credits_client.report_spend(KEY, 8, 5, "run-1")
    assert "Spent 2" in msg and "1 fetch(es) beyond your balance" in msg


def test_report_spend_server_error_warns_never_raises(monkeypatch):
    monkeypatch.setattr(
        credits_client.requests, "post",
        lambda url, json=None, timeout=None: FakeResp(503, {"error": "no database"}))
    msg = credits_client.report_spend(KEY, 8, 5, "run-1")
    assert msg.startswith("Warning:") and "NOT debited" in msg


# --- client: cap resolution ---------------------------------------------

def test_resolve_fetch_cap_plain_without_flag():
    cap, note = credits_client.resolve_fetch_cap("free", KEY, False)
    assert cap == fetch_text_cap("free") and note is None


def test_resolve_fetch_cap_needs_a_key():
    cap, note = credits_client.resolve_fetch_cap("free", None, True)
    assert cap == 5 and "needs --licence KEY" in note


def test_resolve_fetch_cap_extends_by_balance(monkeypatch):
    monkeypatch.setattr(
        credits_client.requests, "get",
        lambda url, params=None, timeout=None: FakeResp(200, {"balance": 500}))
    cap, note = credits_client.resolve_fetch_cap("starter", KEY, True)
    assert cap == 100 + 500
    assert "500 available" in note and "600 posts" in note


def test_resolve_fetch_cap_zero_balance_stays_capped(monkeypatch):
    monkeypatch.setattr(
        credits_client.requests, "get",
        lambda url, params=None, timeout=None: FakeResp(200, {"balance": 0}))
    cap, note = credits_client.resolve_fetch_cap("starter", KEY, True)
    assert cap == 100 and "balance is 0" in note


def test_resolve_fetch_cap_server_down_stays_capped(monkeypatch):
    def boom(*a, **k):
        raise requests.ConnectionError("down")
    monkeypatch.setattr(credits_client.requests, "get", boom)
    cap, note = credits_client.resolve_fetch_cap("starter", KEY, True)
    assert cap == 100 and "could not read your credit balance" in note


def test_credit_pool_for_run(monkeypatch):
    monkeypatch.setattr(
        credits_client.requests, "get",
        lambda url, params=None, timeout=None: FakeResp(200, {"balance": 500}))
    pool, note = credits_client.credit_pool_for_run(KEY, True)
    assert pool == 500 and "500 available" in note
    pool, note = credits_client.credit_pool_for_run(None, True)
    assert pool == 0 and "needs --licence KEY" in note
    pool, note = credits_client.credit_pool_for_run(KEY, False)
    assert (pool, note) == (0, None)


# --- constant sync: pricing.yaml / plans.py / functions/_lib/credits.js

def test_topup_constants_agree():
    sys.path.insert(0, str(ROOT / "scripts"))
    import sync_pricing
    pricing = sync_pricing.load_pricing()
    assert pricing["launch"]["topup_credits"] == 500
    assert TOPUP == {"price": 15, "credits": 500}
    js = (ROOT / "functions" / "_lib" / "credits.js").read_text()
    assert re.search(r"CREDITS_PER_TOPUP\s*=\s*500\b", js)
    assert re.search(r"TOPUP_PRICE\s*=\s*15\b", js)


def test_js_fetch_text_included_matches_plans():
    js = (ROOT / "functions" / "_lib" / "credits.js").read_text()
    block = re.search(r"FETCH_TEXT_INCLUDED\s*=\s*\{([^}]*)\}", js)
    assert block, "FETCH_TEXT_INCLUDED object missing from credits.js"
    for tier, caps in PLAN_CAPS.items():
        m = re.search(rf"{tier}\s*:\s*(\d+)", block.group(1))
        assert m, f"{tier} missing from FETCH_TEXT_INCLUDED"
        assert int(m.group(1)) == caps["fetch_text"], (
            f"{tier}: JS says {m.group(1)}, plans.py says {caps['fetch_text']}")


# --- CLI wiring: the flag exists on all four fetch commands -------------

@pytest.mark.parametrize("cmd", ["archive", "diff", "find", "batch"])
def test_fetch_credits_flag_listed(cmd):
    res = CliRunner().invoke(main, [cmd, "--help"])
    assert res.exit_code == 0, res.output
    assert "--fetch-credits" in res.output


# --- CLI wiring: archive extends the cap and reports the spend --------

def _rows(n):
    return [["urlkey", "20200101000000", f"https://x.com/a/status/{i}",
             "text/html", "200", "abc", "10"] for i in range(n)]


def test_archive_fetch_credits_extends_cap_and_reports_spend(monkeypatch, tmp_path):
    key = make_key("starter", SECRET)
    monkeypatch.setenv("WAYBACK_SOCIAL_LICENCE_SECRET", SECRET)
    monkeypatch.setattr("wayback_social.commands.archive.query_many",
                        lambda patterns, **k: (_rows(103), None))
    seen = {}

    def fake_parse(self, fetch_text=False, workers=5, progress=None,
                   fetch_cap=None, **kw):
        seen["fetch_cap"] = fetch_cap
        return [{"original_post_url": f"https://x.com/a/status/{i}",
                 "available_post_text": f"text {i}"} for i in range(103)]
    monkeypatch.setattr(PostsParser, "parse", fake_parse)
    monkeypatch.setattr(
        credits_client.requests, "get",
        lambda url, params=None, timeout=None: FakeResp(200, {"balance": 500}))
    posted = {}

    def fake_post(url, json=None, timeout=None):
        posted.update(json)
        return FakeResp(200, {"debited": 3, "balance": 497, "shortfall": 0})
    monkeypatch.setattr(credits_client.requests, "post", fake_post)

    res = CliRunner().invoke(main, ["archive", "x", "someone",
                                    "--plan", "free", "--licence", key,
                                    "--fetch-credits", "--format", "csv",
                                    "--out-dir", str(tmp_path)])
    assert res.exit_code == 0, res.output
    # starter cap 100 + 500 credits = 600 fetch cap
    assert seen["fetch_cap"] == 600
    # 103 recovered - 100 included = 3 debited
    assert posted["key"] == key and posted["fetched"] == 103
    assert isinstance(posted["idempotency_key"], str) and posted["idempotency_key"]
    assert "Spent 3 text-fetch credit(s); balance 497." in res.output


def test_archive_fetch_credits_without_key_stays_capped(monkeypatch, tmp_path):
    monkeypatch.setattr("wayback_social.commands.archive.query_many",
                        lambda patterns, **k: (_rows(3), None))
    seen = {}

    def fake_parse(self, fetch_text=False, workers=5, progress=None,
                   fetch_cap=None, **kw):
        seen["fetch_cap"] = fetch_cap
        return [{"available_post_text": "t"} for _ in range(3)]
    monkeypatch.setattr(PostsParser, "parse", fake_parse)

    def boom(*a, **k):
        raise AssertionError("no ledger call without a key")
    monkeypatch.setattr(credits_client.requests, "get", boom)
    monkeypatch.setattr(credits_client.requests, "post", boom)

    res = CliRunner().invoke(main, ["archive", "x", "someone",
                                    "--plan", "free", "--fetch-credits",
                                    "--format", "csv",
                                    "--out-dir", str(tmp_path)])
    assert res.exit_code == 0, res.output
    assert seen["fetch_cap"] == 5  # free included cap, no extension
    assert "needs --licence KEY" in res.output
    assert "Spent" not in res.output


def test_batch_fetch_credits_spends_per_target(monkeypatch, tmp_path):
    key = make_key("starter", SECRET)
    monkeypatch.setenv("WAYBACK_SOCIAL_LICENCE_SECRET", SECRET)
    targets = tmp_path / "targets.txt"
    targets.write_text("x alice\nx bob\n")
    monkeypatch.setattr("wayback_social.commands.batch.query_many",
                        lambda patterns, **k: (_rows(8), None))
    caps = []

    def fake_parse(self, fetch_text=False, workers=5, progress=None,
                   fetch_cap=None, **kw):
        caps.append(fetch_cap)
        return [{"available_post_text": f"t{i}"} for i in range(103)]
    monkeypatch.setattr(PostsParser, "parse", fake_parse)
    monkeypatch.setattr(
        credits_client.requests, "get",
        lambda url, params=None, timeout=None: FakeResp(200, {"balance": 500}))
    posts = []

    def fake_post(url, json=None, timeout=None):
        posts.append(dict(json))
        return FakeResp(200, {"debited": 3, "balance": 497, "shortfall": 0})
    monkeypatch.setattr(credits_client.requests, "post", fake_post)

    res = CliRunner().invoke(main, ["batch", str(targets),
                                    "--plan", "free", "--licence", key,
                                    "--fetch-text", "--fetch-credits",
                                    "--format", "csv",
                                    "--out-dir", str(tmp_path)])
    assert res.exit_code == 0, res.output
    # target 1: starter cap 100 + 500 pool = 600. 103 recovered - 100
    # included = 3 debited, so the pool drops to 497 and target 2's
    # cap is 100 + 497 = 597. One spend POST per target, each with
    # its own idempotency key.
    assert caps == [600, 597]
    assert len(posts) == 2
    assert all(p["fetched"] == 103 and p["key"] == key for p in posts)
    assert len({p["idempotency_key"] for p in posts}) == 2
    assert res.output.count("Spent 3 text-fetch credit(s); balance 497.") == 2
    assert "500 available" in res.output
