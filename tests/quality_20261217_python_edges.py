"""Track C quality edges 2026-12-17: Python pure logic (networks/plans/diff).

Pure logic, no network/secrets. The quality_ prefix is track ownership:
`pytest tests/` glob discovery does NOT collect this file. Run explicitly:
    python -m pytest tests/quality_20261217_python_edges.py -q
or via scripts/quality_20261217_run.py. See
docs/quality-2026-12-17-trackC-evaluation.md for the CI wiring step.
"""
import pytest

from wayback_social.diff import diff_exports, summarise
from wayback_social.networks import detect_network, get_network, list_networks
from wayback_social.plans import (
    PLAN_CAPS, cap_batch_targets, cap_find_networks, cap_limit, get_caps,
    has_feature, plan_exports,
)
from wayback_social.presets import get_preset, list_presets

EXPECTED_14 = ["x", "instagram", "facebook", "tiktok", "youtube", "reddit",
               "linkedin", "threads", "bluesky", "mastodon", "pinterest",
               "tumblr", "twitch", "medium"]


def test_network_registry_is_exactly_the_14_broad_networks():
    assert [n.id for n in list_networks()] == EXPECTED_14
    assert len({n.id for n in list_networks()}) == 14  # no duplicate ids
    for n in list_networks():
        assert n.patterns, n.id  # every network searchable


def test_get_network_case_space_and_unknown():
    assert get_network(" X ").id == "x"
    assert get_network("Instagram").id == "instagram"
    assert get_network("myspace") is None
    assert get_network("") is None


def test_detect_network_real_hosts():
    cases = {
        "https://x.com/jack/status/20": "x",
        "https://twitter.com/jack/status/20": "x",
        "https://www.instagram.com/jack/p/1": "instagram",
        "https://youtu.be/abc123": "youtube",
        "https://old.reddit.com/user/jack": "reddit",
        "https://bsky.app/profile/jack.bsky.social": "bluesky",
        "https://jack.tumblr.com/post/1": "tumblr",
        "https://example.com/about": None,
        "": None,
    }
    for url, want in cases.items():
        got = detect_network(url)
        assert (got.id if got else None) == want, url


def test_detect_network_substring_spoof_rejected():
    """Hostname suffix-match (Track A fix): spoof/query URLs do not detect."""
    assert detect_network("https://notx.com/jack") is None
    assert detect_network("https://x.com.evil.com/jack") is None
    assert detect_network("https://example.com/?next=instagram.com/jack") is None
    assert detect_network("https://instagram.com.evil.com/jack") is None


def test_plan_caps_monotonic_and_copy_is_defensive():
    tiers = ["free", "starter", "pro", "studio"]
    for cap in ["archive_limit", "find_networks", "batch_targets", "fetch_text"]:
        values = [PLAN_CAPS[t][cap] for t in tiers]
        assert values == sorted(values), cap
    assert PLAN_CAPS["pro"]["find_networks"] == 14
    caps = get_caps("free")
    caps["archive_limit"] = 999999
    assert get_caps("free")["archive_limit"] != 999999  # mutation does not leak
    with pytest.raises(KeyError):
        get_caps("enterprise")  # unknown plan fails loud, not silently free


def test_cap_helpers_boundaries():
    assert cap_limit("free", None)[0] == PLAN_CAPS["free"]["archive_limit"]
    assert cap_limit("free", 5) == (5, False)
    over = PLAN_CAPS["free"]["archive_limit"] + 1
    assert cap_limit("free", over) == (PLAN_CAPS["free"]["archive_limit"], True)
    assert cap_find_networks("free", 14)[1] is True   # free cannot see all 14
    assert cap_find_networks("pro", 14) == (14, False)
    assert cap_batch_targets("starter", 10) == (10, False)
    # KNOWN GAP (characterization, sev4): negative/zero limits pass through.
    assert cap_limit("free", -5) == (-5, False)
    assert cap_limit("free", 0) == (0, False)


def test_feature_and_export_gates():
    assert has_feature("free", "keyword_search") is False
    assert has_feature("pro", "keyword_search") is True
    assert has_feature("studio", "no_such_feature") is False  # unknown = off
    exports = plan_exports("studio")
    exports.append("mutated")
    assert "mutated" not in plan_exports("studio")


def test_presets_lookup_normalizes():
    assert list_presets()
    first = list_presets()[0]
    assert get_preset(first.id.upper()).id == first.id
    assert get_preset("no-such-preset") is None


def test_diff_exports_removed_added_kept_and_dedupe():
    old = [{"post_id": "1", "archived_timestamp": "20200101000000"},
           {"post_id": "1", "archived_timestamp": "20210101000000"},
           {"post_id": "2", "archived_timestamp": "20200101000000"},
           {"post_id": "", "archived_timestamp": "20200101000000"}]  # listing row skipped
    new = [{"post_id": "1", "archived_timestamp": "20220101000000"},
           {"post_id": "3", "archived_timestamp": "20220101000000"}]
    d = diff_exports(old, new)
    assert (d["removed"], d["added"], d["kept"]) == (1, 1, 1)
    kept = d["kept_rows"][0]
    assert kept["first_archived_timestamp"] == "20200101000000"  # from OLD export
    assert kept["last_archived_timestamp"] == "20210101000000"
    assert diff_exports([], []) == {"removed": 0, "added": 0, "kept": 0,
                                    "removed_rows": [], "added_rows": [],
                                    "kept_rows": []}


def test_summarise_unknown_is_not_zero_and_not_deleted():
    s = summarise([{"live_verdict": "live"}, {"live_verdict": "deleted"}, {}])
    assert s["total_posts"] == 3
    assert s["deleted"] == 1 and s["unknown"] == 1
    assert s["deleted_share"] == round(1 / 3, 3)
    assert summarise([])["deleted_share"] == 0
    # KNOWN GAP (characterization, sev4): unrecognised verdict gets its own
    # key instead of folding into unknown.
    assert summarise([{"live_verdict": "weird"}])["weird"] == 1
