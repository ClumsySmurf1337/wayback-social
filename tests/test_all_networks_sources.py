"""All-networks = ALL archive/cache sources x ALL 14 networks.

Guards the 2026-12-14 fix: Arquivo.pt CDX and Ghostarchive search
are generic URL-prefix indexes (verified live), so no source may
artificially limit itself to X/Bluesky/Mastodon again. Web pattern
maps must cover every network and stay in sync with the package.
"""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
NETS = ["x", "instagram", "facebook", "tiktok", "youtube", "reddit",
        "linkedin", "threads", "bluesky", "mastodon", "pinterest",
        "tumblr", "twitch", "medium"]


def read(p):
    return (ROOT / p).read_text()


def test_every_source_covers_all_14_networks():
    for f, marker in [("web/console.js", "NETWORKS"),
                      ("web/arquivo.js", "ARQUIVO_PATTERNS"),
                      ("web/ghostarchive.js", "GHOST_PATTERNS"),
                      ("web/commoncrawl.js", "CC_PATTERNS")]:
        text = read(f)
        for net in NETS:
            assert re.search(rf"\b{net}\s*:", text), f"{f} missing {net}"
    from wayback_social.arquivo import CDX_PATTERNS
    assert sorted(CDX_PATTERNS) == sorted(NETS)


def test_host_variants_present():
    console = read("web/console.js")
    for pat in ["threads.com/@{id}", "threads.net/@{id}",
                "old.reddit.com/user/{id}", "youtube.com/c/{id}",
                "youtube.com/user/{id}", "linkedin.com/posts/{id}",
                "tumblr.com/{id}", "{id}.medium.com",
                "mobile.twitter.com/{id}", "m.facebook.com/{id}",
                "tiktok.com/@{id}/photo"]:
        assert pat in console, pat


def test_broad_runs_all_sources_not_zero_only():
    modes = read("web/modes.js")
    assert "runFallbacks(fallbacks)" in modes
    assert 'count === 0 && Date.now() < deadline' not in modes
    for net in ["reddit", "tumblr", "medium", "pinterest", "youtube"]:
        assert f'"{net}"' in modes.split("includes(net)")[0][-200:]


def test_live_networks_expanded():
    live = read("functions/api/live-posts.js")
    for net in ["bluesky", "mastodon", "reddit", "tumblr", "medium",
                "pinterest", "youtube"]:
        assert f'"{net}"' in live
    assert "arctic-shift" in live  # Reddit RSS/.json dead 2026
    assert "mastodonTarget" in live  # any instance, not just .social


def test_no_source_names_or_archive_links_in_public_copy():
    # Internal names only; public UI is source-hidden, own viewer.
    for f in ["web/render-rows.js", "web/modes.js"]:
        text = read(f)
        assert "web.archive.org/web/" not in text
    assert "No longer live" in read("web/render-rows.js")
    assert "unique posts" in read("web/render-rows.js")


def test_package_patterns_sync():
    from wayback_social.networks import NETWORKS
    assert [n.id for n in NETWORKS] == NETS
    by_id = {n.id: n for n in NETWORKS}
    assert any("threads.com" in p for p in by_id["threads"].patterns)
    assert any("old.reddit" in p for p in by_id["reddit"].patterns)
    assert any("c/{id}" in p for p in by_id["youtube"].patterns)
