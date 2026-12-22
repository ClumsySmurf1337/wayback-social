"""Dashboard tests — dashboard.html (localStorage-only, never uploaded).

The dashboard shows tier, usage this month, search history and the
licence box. History/usage are written by index.html searches into
localStorage (ws_history, ws_usage_YYYY-MM, ws_licence_tier).
"""
import json
from pathlib import Path

import pytest

from conftest import BASE_URL, goto, require_feature, shot
from test_licence import mint, verify_on_page


def goto_dashboard(page, path="/dashboard.html"):
    page.goto(BASE_URL + path, wait_until="domcontentloaded")
    page.wait_for_selector("#tier-badge", state="attached", timeout=15_000)  # hidden signed-out (auth gate)
    return page


def test_dashboard_signed_out_shows_only_signin_prompt(page):
    # Auth gate (2026-12-12): signed out, no tier/usage/billing/
    # history — only the sign-in prompt.
    page.add_init_script("window.__internal_ClerkUICtor = function(){}; window.Clerk = {user:null, session:null, load:()=>Promise.resolve(), addListener:()=>{}, openSignIn:()=>{}, openSignUp:()=>{}};")
    goto_dashboard(page)
    page.wait_for_function("document.documentElement.dataset.authState === 'signed-out'")
    assert "dashboard" in page.url
    assert not page.locator("#tier-badge").is_visible()
    assert not page.locator("#usage").is_visible()
    assert not page.locator("#billing-card").is_visible()
    assert not page.locator("#history").is_visible()
    assert page.locator("#account-card").is_visible()
    assert "Sign in" in page.locator("#account-card").inner_text()
    shot(page, "dashboard.png")


def test_dashboard_history_from_localstorage(signed_in_page):
    page = signed_in_page
    entry = [{
        "at": "2026-11-26T14:00:00.000Z", "network": "x",
        "handle": "jack", "captures": 1928,
    }]
    page.add_init_script(
        f"localStorage.setItem('ws_history', JSON.stringify({json.dumps(entry)}));"
    )
    goto_dashboard(page)
    assert not page.locator("#history-empty").is_visible()
    row = page.locator("#history tbody tr").first.inner_text()
    assert "jack" in row and "1928" in row, row
    link = page.locator('#history tbody tr a').first.get_attribute("href")
    assert link == "#search", link
    page.locator("#history tbody tr a").first.click()
    assert page.locator("#handle").input_value() == "jack"
    assert "jack" not in page.url
    # Clear history empties the table and restores the empty message.
    page.click("#clear-history")
    assert page.locator("#history-empty").is_visible()
    assert page.evaluate("localStorage.getItem('ws_history')") in (None, "[]")



def test_dashboard_history_post_url_opens_url_mode(signed_in_page):
    page = signed_in_page
    entry = [{"at": "2026-11-26T14:00:00.000Z", "network": "x",
              "handle": "https://x.com/example/status/123", "captures": 1}]
    page.add_init_script(
        f"localStorage.setItem('ws_history', JSON.stringify({json.dumps(entry)}));"
    )
    goto_dashboard(page)
    page.locator("#history tbody tr a").first.click()
    assert page.locator("#stab-url").get_attribute("aria-selected") == "true"
    assert page.locator("#post-url").input_value() == entry[0]["handle"]
    assert "example" not in page.url
    assert page.locator("#status").inner_text() == ""


def test_dashboard_log_evidence_blocked_on_free(signed_in_page):
    page = signed_in_page
    # Issue #15: free includes 0 evidence reports, so logging is blocked
    # from the first click — the button shows the Studio-feature reason
    # instead of incrementing (the old test expected "1 / 0", the
    # pre-#15 dumb-counter behaviour).
    goto_dashboard(page)
    page.wait_for_function("document.documentElement.dataset.authState === 'signed-in'")
    page.wait_for_function("document.getElementById('usage').innerText.includes('0 / 0')")
    before = page.locator("#usage").inner_text()
    assert "0 / 0" in before, before
    page.click("#log-evidence")
    after = page.locator("#usage").inner_text()
    assert "0 / 0" in after, after
    note = page.locator("#usage-note").inner_text()
    assert "Studio feature" in note, note
    assert "pricing" in note.lower(), note


def test_dashboard_log_evidence_increments_studio(page):
    # Issue #15: Studio includes 10 reports — logging counts up, and the
    # 11th log is blocked with the top-up prompt.
    key = mint("studio")
    goto_dashboard(page)
    page.fill("#licence-key", key)
    page.click("#licence-verify")
    page.wait_for_function(
        "document.getElementById('licence-status').innerText.includes('Demo key active')",
        timeout=15_000,
    )
    assert "Studio" in page.locator("#tier-badge").inner_text()
    assert "0 / 10" in page.locator("#usage").inner_text()
    page.click("#log-evidence")
    assert "1 / 10" in page.locator("#usage").inner_text()
    for _ in range(9):
        page.click("#log-evidence")
    assert "10 / 10" in page.locator("#usage").inner_text()
    page.click("#log-evidence")
    assert "10 / 10" in page.locator("#usage").inner_text()
    note = page.locator("#usage-note").inner_text()
    assert "used up" in note or "top-up" in note, note


def test_dashboard_licence_verify_pro(page):
    key = mint("pro")
    goto_dashboard(page)
    page.fill("#licence-key", key)
    page.click("#licence-verify")
    # Same overwrite as index (see test_licence.verify_on_page): the
    # final text for a demo key is "Demo key active: ...", not
    # "Licence verified".
    page.wait_for_function(
        "['Demo key active', 'Licence active', 'Licence verified', 'Invalid key'].some("
        "  t => document.getElementById('licence-status').innerText.includes(t))",
        timeout=15_000,
    )
    status = page.locator("#licence-status").inner_text()
    assert "Pro Pack" in status, status
    assert "Pro Pack" in page.locator("#tier-badge").inner_text()
    assert "2500" in page.locator("#usage").inner_text()
    # Dashboard and index share the tier (same localStorage keys).
    page.goto(BASE_URL + "/index.html", wait_until="domcontentloaded")
    page.wait_for_selector("#go")
    assert "Pro Pack" in page.locator("#tier-badge").inner_text()


def test_dashboard_bad_licence_rejected(page):
    goto_dashboard(page)
    page.fill("#licence-key", "DP1-STUDIO-AAAAAAAAAAAAAAAA-00000000")
    page.click("#licence-verify")
    page.wait_for_function(
        "document.getElementById('licence-status').innerText.includes('Invalid key')",
        timeout=15_000,
    )
    assert "Free plan" in page.locator("#tier-badge").inner_text()


def test_no_console_errors_on_dashboard(page, dev_server):
    # The dashboard calls /api/* (runtime-config, evidence-usage) on
    # load, so it must run against the dev server — the plain static
    # server 404s /api/config and the browser logs it as a console
    # error. The dev server is the faithful local replica of
    # production (all /api/* routed). The Clerk CDN script (jsDelivr)
    # cannot load in sandboxed Chromium (the egress proxy blocks it;
    # curl reaches it and the deployed site loads it fine) — that one
    # environmental failure is ignored, not our code.
    from conftest import DEV_PORT
    errors = []

    def _on_console(m):
        if m.type == "error" and "cdn.jsdelivr.net" not in m.text:
            errors.append(m.text)

    page.on("console", _on_console)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"http://127.0.0.1:{DEV_PORT}/dashboard.html",
              wait_until="domcontentloaded")
    page.wait_for_selector("#tier-badge", state="attached", timeout=15_000)  # hidden signed-out (auth gate)
    assert not errors, f"console/page errors on dashboard: {errors}"


def test_no_third_party_trackers(page):
    """Privacy claim: no third-party analytics/tracker requests on load."""
    goto(page)
    urls = []

    def _collect(request):
        urls.append(request.url)

    page.on("request", _collect)
    page.reload()
    page.wait_for_selector("#go")
    third = [u for u in urls if any(h in u for h in (
        "google-analytics", "googletagmanager", "hotjar", "segment",
        "mixpanel", "plausible", "clarity.ms", "facebook.net"))]
    assert not third, f"third-party trackers loaded: {third}"


def test_dashboard_signed_in_shows_account(signed_in_page):
    # Signed-in fixture (stubbed Clerk): auth gate opens, account
    # card shows the user; account APIs mocked at the route layer.
    signed_in_page.route("**/api/link-licence", lambda r: r.fulfill(
        status=200, content_type="application/json",
        body='{"linked": true, "tier": "pro", "email": "e2e@example.com"}'))
    signed_in_page.route("**/api/trial", lambda r: r.fulfill(
        status=200, content_type="application/json",
        body='{"trial_available": false}'))
    goto_dashboard(signed_in_page)
    signed_in_page.wait_for_function(
        "document.getElementById('account-status').textContent.includes('Signed in')",
        timeout=15_000)
    assert signed_in_page.locator("#tier-badge").is_visible()
    signed_in_page.locator('.header-account summary').click()
    signed_in_page.get_by_role('link', name='Billing', exact=True).click()
    assert signed_in_page.locator("#billing-card").is_visible()


def test_dashboard_search_with_simulated_archives(signed_in_page, dev_server):
    """Exercise the real dashboard controller with explicitly simulated rows."""
    page = signed_in_page
    header = ["urlkey", "timestamp", "original", "mimetype", "statuscode", "digest", "length"]
    row = ["test,example)/post/1", "20261201000000", "https://x.com/example/status/1", "text/html", "200", "TEST", "1"]
    observed = []
    def cdx(route):
        observed.append(route.request.headers.get("x-archivecheck-search-mode"))
        route.fulfill(status=200, content_type="application/json", body=json.dumps([header, row]))
    page.route("**/api/cdx*", cdx)
    for source in ("arquivo", "ghostarchive", "commoncrawl", "live-posts", "memgator"):
        page.route("**/api/" + source + "*", lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps([header])))
    page.goto("http://127.0.0.1:8902/dashboard.html?cdx=proxy", wait_until="domcontentloaded")
    page.locator("#handle").wait_for(state="visible")
    page.locator("#network").select_option("x")
    page.locator("#handle").fill("example")
    page.locator("#go").click()
    page.locator("#results tbody tr").first.wait_for(state="visible", timeout=30000)
    assert "example/status/1" in page.locator("#results tbody").inner_text()
    assert observed and all(mode is None for mode in observed)


def test_home_free_search_with_simulated_archives(signed_in_page, dev_server):
    """The signed-in homepage requests Free mode; mock rows are test-only."""
    page = signed_in_page
    header = ["urlkey", "timestamp", "original", "mimetype", "statuscode", "digest", "length"]
    row = ["test,example)/post/1", "20261201000000", "https://x.com/example/status/1", "text/html", "200", "TEST", "1"]
    observed = []
    def cdx(route):
        observed.append(route.request.headers.get("x-archivecheck-search-mode"))
        route.fulfill(status=200, content_type="application/json", body=json.dumps([header, row]))
    page.route("**/api/cdx*", cdx)
    for source in ("arquivo", "ghostarchive", "commoncrawl", "live-posts", "memgator"):
        page.route("**/api/" + source + "*", lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps([header])))
    page.goto("http://127.0.0.1:8902/?cdx=proxy&preset=legal", wait_until="domcontentloaded")
    page.locator("#handle").wait_for(state="visible")
    assert page.locator("#network").input_value() == "x"
    assert page.locator('#network option[value="__all"]').count() == 0
    assert not page.locator("#broad").is_checked()
    assert 'captures per search' in page.locator('#tier-badge').inner_text()
    assert 'networks shown' not in page.locator('#tier-badge').inner_text()
    assert 'last 2 years' in page.locator('#date-note').inner_text()
    page.locator("#handle").fill("example")
    page.locator("#go").click()
    page.locator("#results tbody tr").first.wait_for(state="visible", timeout=30000)
    assert observed and all(mode == "free" for mode in observed)
    assert "example/status/1" in page.locator("#results tbody").inner_text()


def test_home_query_handoff_waits_for_simulated_sign_in(page):
    """Keep an unfinished query in this tab and restore only after sign-in."""
    assert BASE_URL.startswith(('http://127.0.0.1:', 'http://localhost:'))
    page.add_init_script("""
window.__internal_ClerkUICtor = function () {};
window.Clerk = {
  user: null, session: null,
  load: function () { return Promise.resolve(); },
  addListener: function (listener) { window.__testAuthListener = listener; },
  mountSignIn: function (mount) { mount.textContent = 'Simulated sign-in'; },
  unmountSignIn: function () {},
  openSignIn: function () {}, openSignUp: function () {}
};
""")
    page.goto(BASE_URL + '/', wait_until='domcontentloaded')
    page.wait_for_function("document.documentElement.dataset.authState === 'signed-out'")
    page.locator('#network').select_option('instagram')
    page.locator('#handle').fill('example_handle')
    page.get_by_role('link', name='Open the full search workspace').click()
    page.wait_for_url('**/dashboard.html#search')
    page.wait_for_function("document.documentElement.dataset.authState === 'signed-out'")
    assert not page.locator('#search').is_visible()
    assert 'example_handle' not in page.url
    assert page.evaluate("sessionStorage.getItem('archivecheck.search-handoff.v1')")
    page.locator('#account-signin').click()
    assert page.locator('#auth-modal').is_visible()
    page.evaluate("""() => {
      window.Clerk.user = { id: 'user_e2e', firstName: 'E2E',
        primaryEmailAddress: { emailAddress: 'e2e@example.com' } };
      window.Clerk.session = { getToken: () => Promise.resolve('e2e-token') };
      window.__testAuthListener();
    }""")
    page.locator('#search').wait_for(state='visible')
    assert not page.locator('#auth-modal').is_visible()
    page.wait_for_function("document.getElementById('handle').value === 'example_handle'")
    assert page.locator('#network').input_value() == 'instagram'
    assert not page.locator('#broad').is_checked()
    assert page.locator('#handle').evaluate('(element) => document.activeElement === element')
    assert page.locator('#status').inner_text() == ''
    assert page.evaluate("sessionStorage.getItem('archivecheck.search-handoff.v1')") is None


@pytest.mark.parametrize('outcome', ['empty', 'partial', 'failure'])
@pytest.mark.parametrize('width,label', [(390, 'mobile'), (1280, 'desktop')])
def test_home_search_outcomes_are_honest(page, dev_server, outcome, width, label):
    """Simulated providers distinguish no results from unavailable indexes."""
    page.set_viewport_size({'width': width, 'height': 844})
    header = ['urlkey', 'timestamp', 'original', 'mimetype', 'statuscode', 'digest', 'length']
    row = ['test,example)/post/1', '20261201000000', 'https://x.com/example/status/1', 'text/html', '200', 'TEST', '1']
    simulated = {'outcome': outcome}
    def respond(route):
        url = route.request.url
        is_cdx = '/api/cdx' in url
        is_arquivo = 'arquivo' in url
        if simulated['outcome'] == 'failure' or (simulated['outcome'] == 'partial' and is_arquivo):
            route.abort()
            return
        rows = [header] + ([row] if is_cdx and simulated['outcome'] == 'partial' else [])
        route.fulfill(status=200, content_type='application/json', body=json.dumps(rows))
    for pattern in ('**/api/cdx**', '**/api/arquivo**', '**/arquivo.pt/**',
                    '**/api/ghostarchive**', '**/api/commoncrawl**',
                    '**/api/live-posts**', '**/api/memgator**'):
        page.route(pattern, respond)
    page.goto('http://127.0.0.1:8902/?cdx=proxy', wait_until='domcontentloaded')
    page.locator('#handle').fill('example')
    page.locator('#go').click()
    if outcome == 'empty':
        page.wait_for_function("document.getElementById('status').textContent.includes('No captures found')", timeout=30000)
        assert 'Dashboard' in page.locator('#status').inner_text()
        assert page.locator('#results tbody tr').count() == 0
    elif outcome == 'partial':
        page.wait_for_function("document.getElementById('status').textContent.includes('may be incomplete') || document.getElementById('status').textContent.includes('may be missing')", timeout=30000)
        assert page.locator('#results tbody tr').count() == 1
        assert page.locator('#csv').is_visible()
        assert not page.locator('#json').is_visible()
        assert not page.locator('#results-tabs').is_visible()
        assert not page.locator('.home-sample').is_visible()
        if width == 390:
            assert not page.locator('#search .v5-swipe').is_visible()
            assert page.locator('#results thead').evaluate("el => getComputedStyle(el).display") != 'none'
            assert page.locator('#results tbody tr td').first.evaluate("el => getComputedStyle(el, '::before').content") == '"Archived"'
    else:
        page.locator('#fail-actions').wait_for(state='visible', timeout=30000)
        assert page.locator('#retry').is_visible()
        assert page.locator('#results tbody tr').count() == 0
    dimensions = page.evaluate('''() => ({viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth})''')
    assert dimensions['content'] <= dimensions['viewport'] + 1, dimensions
    capture_root = Path(__file__).resolve().parents[2] / 'redesign' / 'proposed-redesign' / 'captures' / '2026-12-21-search-states'
    capture_root.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(capture_root / f'{outcome}-{label}.png'), full_page=True)
    # Screenshots are review artifacts: mark the simulated source visibly.
    page.evaluate("""() => {
      const label = document.createElement('div');
      label.textContent = 'TEST PREVIEW — simulated archive responses';
      label.style.cssText = 'padding:10px;text-align:center;font:600 14px system-ui;background:#fff4ce;color:#312300';
      document.body.prepend(label);
    }""")
    page.screenshot(path=str(Path(__file__).resolve().parents[2] / 'redesign' / 'proposed-redesign' / 'images' / ('preview-search-' + outcome + '-simulated-' + label + '.png')), full_page=True)
    if outcome == 'failure':
        simulated['outcome'] = 'empty'
        page.locator('#retry').focus()
        page.locator('#retry').press('Enter')
        page.wait_for_function("document.getElementById('status').textContent.includes('No captures found')", timeout=30000)
        assert page.locator('#results tbody tr').count() == 0
        assert not page.locator('#fail-actions').is_visible()
        if label == 'mobile':
            simulated['outcome'] = 'failure'
            page.locator('#go').click()
            page.locator('#fail-actions').wait_for(state='visible', timeout=30000)
            page.get_by_role('button', name='View sample report').click()
            page.wait_for_url('**/sample.html')
            assert 'NOT a live result' in page.locator('header').inner_text()


def test_dashboard_studio_account_evidence_limit_with_simulated_account(signed_in_page):
    """Exercise current account-linked Studio UI; mocked responses are not purchases."""
    page = signed_in_page
    page.route('**/api/link-licence', lambda route: route.fulfill(
        status=200, content_type='application/json',
        body=json.dumps({'linked': True, 'tier': 'studio', 'email': 'e2e@example.com'})))
    page.route('**/api/evidence-usage*', lambda route: route.fulfill(
        status=200, content_type='application/json',
        body=json.dumps({'used': 0, 'included': 10, 'remaining': 10,
                         'tier': 'studio', 'source': 'server', 'verified': True})))
    goto_dashboard(page)
    page.wait_for_function("document.getElementById('tier-badge').textContent.includes('Studio')")
    page.wait_for_function("document.getElementById('usage').innerText.includes('0 / 10')")
    page.click('#log-evidence')
    page.wait_for_function("document.getElementById('usage').innerText.includes('1 / 10')")
    for _ in range(9):
        page.click('#log-evidence')
    page.wait_for_function("document.getElementById('usage').innerText.includes('10 / 10')")
    page.click('#log-evidence')
    assert '10 / 10' in page.locator('#usage').inner_text()
    assert 'used up' in page.locator('#usage-note').inner_text().lower()
