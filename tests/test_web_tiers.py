"""Tests for web tier enforcement (v1.5) — Node + local HTTP server.

Licence verification runs in the browser (licence.js, Web Crypto)
and must agree with the Python implementation (licence.py) — a key
minted in one must verify in the other. Tier caps in licence.js must
match pricing.yaml / plans.py, or the page would promise caps the
CLI does not enforce.
"""
from __future__ import annotations

import functools
import http.server
import json
import os
import subprocess
import threading
from pathlib import Path

import pytest

from wayback_social import licence as licence_mod
from wayback_social.plans import BUNDLE_CAPS, PLAN_CAPS

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
TEST_SECRET = "test-only-secret-not-shipped"  # #139: explicit, never in web/


def _node(script: str) -> dict:
    out = subprocess.run(["node", "-e", script], capture_output=True,
                         text=True, cwd=ROOT, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_js_mint_verify_roundtrip():
    res = _node("""
const L = require("./web/licence.js");
(async () => {
  const key = await L.mintKey("pro", "test-only-secret-not-shipped");
  const good = await L.verifyKey(key, "test-only-secret-not-shipped");
  const noSecret = await L.verifyKey(key);
  const bad = await L.verifyKey(key.slice(0, -1) + (key.slice(-1) === "0" ? "1" : "0"));
  const malformed = await L.verifyKey("nope");
  console.log(JSON.stringify({key, good, bad, malformed, noSecret, hasDemo: "DEMO_SECRET" in L}));
})();""")
    assert res["good"]["valid"] is True
    assert res["good"]["tier"] == "pro"
    # #139: no shipped demo secret — DP1 without explicit secret fails.
    assert res["noSecret"]["valid"] is False
    assert res["hasDemo"] is False
    assert res["bad"]["valid"] is False
    assert res["malformed"]["valid"] is False


def test_js_verify_any_key_dispatches_dp2():
    # 2026-11-27: the homepage/dashboard verify handlers called
    # LIC.verifyKey (DP1-only), so a real bought DP2 key failed with
    # "malformed key". They now call verifyAnyKey, which dispatches
    # DP1 (demo HMAC) vs DP2 (production Ed25519). This pins that.
    res = _node("""
const L = require("./web/licence.js");
const crypto = require("node:crypto");
(async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const jwk = publicKey.export({ format: "jwk" });
  const random = "ABCDEFGHIJKLMNOP";
  const sig = crypto.sign(null, Buffer.from("DP2:PRO:" + random), privateKey);
  const b64 = sig.toString("base64").replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "");
  const key = "DP2-PRO-" + random + "-" + b64;
  const orig = L.DP2_KEY.jwk;
  L.DP2_KEY.jwk = { kty: "OKP", crv: "Ed25519", x: jwk.x };
  const viaDispatcher = await L.verifyAnyKey(key);
  const direct = await L.verifyKeyDP2(key);
  const oldPath = await L.verifyKey(key);
  L.DP2_KEY.jwk = orig;
  const demoKey = await L.mintKey("starter", "test-only-secret-not-shipped");
  const demoViaDispatcher = await L.verifyAnyKey(demoKey, "test-only-secret-not-shipped");
  console.log(JSON.stringify({ viaDispatcher, direct, oldPath, demoViaDispatcher }));
})();""")
    assert res["viaDispatcher"]["valid"] is True
    assert res["viaDispatcher"]["tier"] == "pro"
    assert res["viaDispatcher"]["scheme"] == "DP2"
    assert res["direct"]["valid"] is True
    assert res["oldPath"]["valid"] is False  # the pre-fix bug, pinned
    assert res["demoViaDispatcher"]["valid"] is True
    assert res["demoViaDispatcher"]["tier"] == "starter"
    assert res["demoViaDispatcher"].get("scheme") != "DP2"


def test_python_key_verifies_in_js():
    key = licence_mod.make_key("studio", TEST_SECRET)
    res = _node(f"""
const L = require("./web/licence.js");
(async () => {{
  console.log(JSON.stringify(await L.verifyKey({json.dumps(key)}, {json.dumps(TEST_SECRET)})));
}})();""")
    assert res["valid"] is True
    assert res["tier"] == "studio"


def test_js_key_verifies_in_python():
    res = _node("""
const L = require("./web/licence.js");
(async () => {
  console.log(JSON.stringify({key: await L.mintKey("starter", "test-only-secret-not-shipped")}));
})();""")
    valid, tier, _reason = licence_mod.verify_key(res["key"], TEST_SECRET)
    assert valid is True
    assert tier == "starter"


def test_js_caps_match_python_caps():
    js = _node("""
const L = require("./web/licence.js");
console.log(JSON.stringify({caps: L.PLAN_CAPS, bundle: L.BUNDLE_CAPS}));""")
    for tier, caps in PLAN_CAPS.items():
        for field in ("archive_limit", "find_networks", "batch_targets",
                      "fetch_text", "evidence_reports", "seats"):
            assert js["caps"][tier][field] == caps[field], (tier, field)
    for field in ("archive_limit", "find_networks", "batch_targets",
                  "fetch_text", "evidence_reports", "seats"):
        assert js["bundle"][field] == BUNDLE_CAPS[field], ("bundle", field)


def test_js_feature_flags_match_python_features():
    # Boolean feature gates live in two places: Python PLAN_FEATURES
    # (pricing.yaml -> plans.py, the CLI's gate) and JS PLAN_CAPS /
    # BUNDLE_CAPS (licence.js, the web console's gate). If they drift,
    # the web would sell a feature the CLI blocks (or block one the
    # CLI allows). keyword_search is the Arquivo.pt gate (issue #8):
    # CDX mode works on every plan, keyword search is Pro+ only —
    # the CLI arquivo command and the web console must agree.
    from wayback_social.plans import BUNDLE_FEATURES, PLAN_FEATURES
    js = _node("""
const L = require("./web/licence.js");
console.log(JSON.stringify({caps: L.PLAN_CAPS, bundle: L.BUNDLE_CAPS}));""")
    for tier, features in PLAN_FEATURES.items():
        for field in ("deleted_diff", "keyword_search"):
            assert js["caps"][tier][field] == features[field], (tier, field)
    for field in ("deleted_diff", "keyword_search"):
        assert js["bundle"][field] == BUNDLE_FEATURES[field], ("bundle", field)


def test_index_has_tier_ui():
    # index.html is a thin shell since the v1.5+branding refactor: the
    # tier/licence/search code lives in console.js, presets + broad
    # search + failure UI in modes.js. The test reads the page AND
    # its scripts, the same set a browser loads.
    html = (WEB / "index.html").read_text(encoding="utf-8")
    js = ((WEB / "console.js").read_text(encoding="utf-8")
          + (WEB / "modes.js").read_text(encoding="utf-8"))
    for needle in ('id="tier-badge"', 'id="account"',
                   "Your plan follows you", 'id="broad"',
                   "dashboard.html"):
        assert needle in html, needle
    assert 'id="licence-key"' not in html  # account-first, no key paste
    for needle in ("ws_licence_tier", "currentCaps()", "recordHistory"):
        assert needle in js, needle


def test_index_has_branding_and_modes_wiring():
    # Approved subdomain branding (docs/subdomain-branding.md) + the
    # issue 16-18 web improvements must be wired into the page.
    html = (WEB / "index.html").read_text(encoding="utf-8")
    for needle in ("branding.js", "console.js", "modes.js",
                   'id="search-hero"', 'id="fail-actions"',
                   'id="broad-results"'):
        assert needle in html, needle
    # Preset picker removed 2026-12-12 (John: no point, did nothing
    # visible) — presets-ui.js stays for subdomain default broad.
    assert 'id="presets"' not in html and 'data-preset=' not in html
    assert "What will you check?" not in html
    # Issue 16: no CLI command anywhere on the web page.
    for banned in ("wayback-social archive", "pipx install",
                   "wayback-social batch"):
        assert banned not in html, banned
    js = (WEB / "console.js").read_text(encoding="utf-8")
    assert "use the CLI" not in js and "install the CLI" not in js
    modes = (WEB / "modes.js").read_text(encoding="utf-8")
    assert "searchBroad" in modes and "showFailure" in modes
    assert "SAMPLES_PER_NETWORK" in modes
    assert "NOT a live result" in modes  # sample is labelled, never live


def test_dashboard_has_usage_history_account():
    html = (WEB / "dashboard.html").read_text(encoding="utf-8")
    for needle in ('id="tier-badge"', 'id="usage"',
                   'id="account-card"', 'id="billing-portal-go"',
                   'id="history"', 'id="clear-history"',
                   'id="log-evidence"', "ws_history", "ws_usage_"):
        assert needle in html, needle
    # Account-first: no licence-key paste fields for web users.
    assert 'id="licence-key"' not in html
    assert "Licence key" not in html


def test_dashboard_and_research_auth_gated():
    # Signed out: only the sign-in prompt — usage/tier/billing/
    # history and research tools ship hidden behind the auth gate
    # (web/auth-ui.js applyAuthGate reveals them on sign-in).
    dash = (WEB / "dashboard.html").read_text(encoding="utf-8")
    assert dash.count("data-auth-required hidden") >= 6
    assert 'id="billing-card" data-auth-required hidden' in dash
    # No login flash (2026-12-14): dashboard ships NO static sign-in
    # buttons — skeleton only, buttons render after Clerk confirms
    # signed-out. Research guest prompt ships hidden + skeleton.
    assert 'data-auth-signin>Sign in</button>' not in dash
    assert "data-auth-loading" in dash and "auth-hint.js" in dash
    assert "account-signin" in dash  # JS-rendered once signed-out confirmed
    # render() must not populate usage/history signed out.
    assert "WS_AUTH.isSignedIn" in dash
    research = (WEB / "research.html").read_text(encoding="utf-8")
    assert 'id="osint-tools" data-auth-required hidden' in research
    assert "data-auth-guest hidden" in research
    assert "data-auth-loading" in research
    assert "data-auth-signin" in research and "data-auth-signup" in research
    assert "Sign in to use research tools" in research
    auth_ui = (WEB / "auth-ui.js").read_text(encoding="utf-8")
    assert "applyAuthGate" in auth_ui


def test_config_has_licence_and_analytics():
    cfg = (WEB / "config.js").read_text(encoding="utf-8")
    assert "LICENCE" in cfg and "demo_secret:" not in cfg  # #139
    assert "REPLACE_PADDLE" not in cfg and "REPLACE_GUMROAD" not in cfg
    assert "?checkout=" not in (WEB / "pricing-ui.js").read_text(encoding="utf-8").split("activeProvider")[1].split("}")[0]
    assert "ANALYTICS" in cfg and "cloudflare-web-analytics" in cfg
    assert "x-licence-key" in cfg  # key sent only to our /api proxies (header)


@pytest.fixture(scope="module")
def web_server():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler,
                                directory=str(WEB))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{server.server_address[1]}"
    server.shutdown()


def test_pages_serve_and_reference_licence(web_server):
    import urllib.request
    for path, needle in (("/index.html", "console.js"),
                         ("/dashboard.html", "ws_history"),
                         ("/licence.js", "WAYBACK_LICENCE"),
                         ("/console.js", "cdxUrl"),
                         ("/modes.js", "searchBroad"),
                         ("/config.js", "ANALYTICS"),
                         ("/robots.txt", "User-agent"),
                         ("/sitemap.xml", "urlset")):
        with urllib.request.urlopen(web_server + path, timeout=10) as r:
            assert r.status == 200, path
            assert needle in r.read().decode("utf-8"), path


def test_seo_checker_still_passes(web_server):
    out = subprocess.run(
        ["python3", "scripts/seo_check.py", web_server],
        capture_output=True, text=True, cwd=ROOT, timeout=60)
    assert out.returncode == 0, out.stdout + out.stderr


def test_cdx_proxy_function(tmp_path):
    """functions/api/cdx.js: allowlists params, adds CORS headers,
    400s without ?url=. Tested with a stubbed fetch (the live path
    is verified separately by hand against real archive.org)."""
    src = ROOT / "functions" / "api" / "cdx.js"
    assert src.is_file(), "CDX proxy function missing"
    # Preserve the functions/ layout: cdx.js imports
    # ../_lib/turnstile.js (shared verifier since Track K item 5),
    # so the lib must be copied alongside it.
    api_dir = tmp_path / "api"
    lib_dir = tmp_path / "_lib"
    api_dir.mkdir(exist_ok=True)
    lib_dir.mkdir(exist_ok=True)
    # cdx.js also imports ../_lib/tier.js + ../_lib/rate-limit.js
    # (server-side caps/rate limiting), and tier.js imports
    # verify-key.js, dp2.js, clerk-session.js — copy the whole chain.
    for lib in ("turnstile.js", "tier.js", "rate-limit.js",
                "verify-key.js", "dp2.js", "clerk-session.js", "broad-gate.js", "broad-gate.js",
                "subscription.js", "suspension.js", "credits.js",
                "stripe-tier.js", "passes.js", "seats.js"):
        (lib_dir / lib).write_text(
            (ROOT / "functions" / "_lib" / lib).read_text(encoding="utf-8"),
            encoding="utf-8")
    mjs = api_dir / "cdx.mjs"
    mjs.write_text(src.read_text(encoding="utf-8"), encoding="utf-8")
    script = f"""
import {{ onRequest }} from {json.dumps(str(mjs))};
const calls = [];
globalThis.fetch = async (url, opts) => {{
  calls.push(url);
  return new Response(JSON.stringify([["x","20060321212430","https://twitter.com/jack/status/20"]]), {{
    status: 200, headers: {{"content-type": "application/json"}} }});
}};
const ok = await onRequest({{ request: new Request("https://example.com/api/cdx?url=twitter.com/jack/status/*&output=json&limit=2&evil=1", {{ headers: {{ Origin: "https://app.deletedproof.northforgelabs.dev" }} }}), env: {{}} }});
const okBody = await ok.text();
const bad = await onRequest({{ request: new Request("https://example.com/api/cdx"), env: {{}} }});
console.log(JSON.stringify({{
  okStatus: ok.status, cors: ok.headers.get("Access-Control-Allow-Origin"),
  called: calls[0] || "", evilDropped: !((calls[0] || "").includes("evil")),
  bodyHasRow: okBody.includes("jack/status/20"),
  badStatus: bad.status }}));
"""
    out = subprocess.run(["node", "--input-type=module", "-e", script],
                         capture_output=True, text=True, cwd=ROOT, timeout=30)
    assert out.returncode == 0, out.stderr
    res = json.loads(out.stdout)
    assert res["okStatus"] == 200
    assert res["cors"] == "https://app.deletedproof.northforgelabs.dev"  # own hosts only, never *
    assert "web.archive.org/cdx/search/cdx" in res["called"]
    assert "url=twitter.com" in res["called"]
    assert res["evilDropped"] is True
    assert res["bodyHasRow"] is True
    assert res["badStatus"] == 400
