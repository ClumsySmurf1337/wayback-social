"""Local responsive smoke checks and review images; no live data or checkout."""
from pathlib import Path
import json
import pytest
from conftest import BASE_URL

BRAND_CONFIG = json.loads((Path(__file__).resolve().parents[2] / 'web' / 'brands.json').read_text())['brands']
PAGES = [('/', 'home'), ('/pricing.html', 'pricing'),
         ('/sample.html', 'sample'), ('/research.html', 'research'), ('/guides/', 'guides'),
         ('/trust.html', 'trust'), ('/terms.html', 'terms'), ('/privacy.html', 'privacy'),
         ('/404.html', '404')]
GUIDES = sorted((Path(__file__).resolve().parents[2] / 'web' / 'guides').glob('*/index.html'))
PAGES += [('/guides/' + guide.parent.name + '/', 'guide-' + guide.parent.name) for guide in GUIDES]

@pytest.mark.parametrize('brand', sorted(BRAND_CONFIG))
@pytest.mark.parametrize('width', [320, 390, 768, 1280])
@pytest.mark.parametrize('path,name', PAGES)
def test_shared_public_pages_reflow_with_each_host_brand(page, brand, width, path, name):
    """Brand identity and theme change without creating a separate layout."""
    page.set_viewport_size({'width': width, 'height': 844})
    page.add_init_script("window.__internal_ClerkUICtor = function(){}; window.Clerk = {user:null, session:null, load:()=>Promise.resolve(), addListener:()=>{}, mountSignIn:()=>{}, mountSignUp:()=>{}, openSignIn:()=>{}, openSignUp:()=>{}};")
    separator = '&' if '?' in path else '?'
    page.goto(BASE_URL + path + separator + 'brand=' + brand, wait_until='domcontentloaded')
    page.wait_for_function("brand => document.body.dataset.brand === brand", arg=brand)
    config = BRAND_CONFIG[brand]
    wordmark = page.locator('.nav-wordmark')
    assert ''.join(wordmark.inner_text().split()) == ''.join(config['name'].split()), (brand, path, wordmark.inner_text())
    footer = page.locator('[data-brand-footer]')
    assert footer.inner_text() == config['footer'], (brand, path, footer.inner_text())
    accent = page.locator('html').evaluate("el => getComputedStyle(el).getPropertyValue('--brand-accent').trim()")
    assert accent.lower() == config['theme']['accent'].lower(), (brand, path, accent)
    dimensions = page.evaluate('''() => ({viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth})''')
    assert dimensions['content'] <= dimensions['viewport'] + 1, (brand, path, width, dimensions)

@pytest.mark.parametrize('brand', sorted(BRAND_CONFIG))
@pytest.mark.parametrize('width', [320, 390, 768, 1280])
def test_signed_in_dashboard_reflows_with_each_host_brand(signed_in_page, brand, width):
    page = signed_in_page
    page.set_viewport_size({'width': width, 'height': 844})
    page.goto(BASE_URL + '/dashboard.html?brand=' + brand, wait_until='domcontentloaded')
    page.wait_for_function("brand => document.body.dataset.brand === brand", arg=brand)
    page.locator('#search').wait_for(state='visible')
    config = BRAND_CONFIG[brand]
    assert ''.join(page.locator('.nav-wordmark').inner_text().split()) == ''.join(config['name'].split())
    assert page.locator('[data-brand-footer]').inner_text() == config['footer']
    accent = page.locator('html').evaluate("el => getComputedStyle(el).getPropertyValue('--brand-accent').trim()")
    assert accent.lower() == config['theme']['accent'].lower()
    dimensions = page.evaluate('''() => ({viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth})''')
    overflow = page.evaluate('''() => Array.from(document.querySelectorAll('body *')).map(el => {
      const r = el.getBoundingClientRect(); return {tag: el.tagName, id: el.id,
        cls: typeof el.className === 'string' ? el.className : '', left: Math.round(r.left),
        right: Math.round(r.right), width: Math.round(r.width)};
    }).filter(x => x.width && x.right > innerWidth + 1 && x.cls !== 'skip-link').slice(0, 8)''')
    assert dimensions['content'] <= dimensions['viewport'] + 1, (brand, width, dimensions, overflow)

@pytest.mark.parametrize('width,label', [(390, 'mobile'), (1280, 'desktop')])
@pytest.mark.parametrize('path,name', PAGES)
def test_page_reflows(page, path, name, width, label):
    page.set_viewport_size({'width': width, 'height': 844})
    page.add_init_script("window.__internal_ClerkUICtor = function(){}; window.Clerk = {user:null, session:null, load:()=>Promise.resolve(), addListener:()=>{}, mountSignIn:()=>{}, mountSignUp:()=>{}};")
    page.goto(BASE_URL + path, wait_until='domcontentloaded')
    page.locator('h1').first.wait_for(state='visible')
    if name == 'research':
        page.wait_for_function("['signed-out', 'unconfigured'].includes(document.documentElement.getAttribute('data-auth-state'))", timeout=15000)
    assert page.locator('main').count() == 1
    assert page.locator('#brand-preview').count() == 0
    page.screenshot(path=str(Path(__file__).resolve().parents[2] / 'redesign' / 'proposed-redesign' / 'images' / ('preview-' + name + '-' + label + '.png')), full_page=True)
    dimensions = page.evaluate('''() => ({viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth})''')
    assert dimensions['content'] <= dimensions['viewport'] + 1, dimensions

@pytest.mark.parametrize('path,expected', [
    ('/', 'Search'), ('/pricing.html', 'Pricing'), ('/guides/', 'Guides'),
    ('/guides/find-deleted-tweets/', 'Guides'), ('/trust.html', 'Trust & safety'),
])
def test_shared_header_marks_the_current_route(page, path, expected):
    """The same header component updates its current page on direct and nested routes."""
    page.add_init_script("window.__internal_ClerkUICtor = function(){}; window.Clerk = {user:null, session:null, load:()=>Promise.resolve(), addListener:()=>{}, mountSignIn:()=>{}, mountSignUp:()=>{}};")
    page.goto(BASE_URL + path, wait_until='domcontentloaded')
    page.wait_for_function("name => Array.from(document.querySelectorAll('.app-shell-nav .nav-link[aria-current=page]')).some(a => a.textContent.trim() === name)", arg=expected)
    active = page.locator('.app-shell-nav .nav-link[aria-current="page"]')
    assert active.count() == 1
    assert active.inner_text().strip() == expected

@pytest.mark.parametrize('width', [390, 1280])
def test_signed_out_dashboard_returns_to_home_sign_in(page, width):
    """There is no signed-out Dashboard; preserve the public entry path."""
    page.set_viewport_size({'width': width, 'height': 844})
    page.add_init_script("window.__internal_ClerkUICtor = function(){}; window.Clerk = {user:null, session:null, load:()=>Promise.resolve(), addListener:()=>{}, mountSignIn:()=>{}, mountSignUp:()=>{}};")
    page.goto(BASE_URL + '/dashboard.html', wait_until='domcontentloaded')
    page.wait_for_url('**/?auth=signin')
    page.wait_for_function("document.documentElement.getAttribute('data-auth-state') === 'signed-out'")
    page.wait_for_function("location.search === ''")
    assert page.locator('h1').inner_text() == 'What did they post — and what did they delete?'
    assert page.get_by_role('heading', name='Dashboard').count() == 0
    assert page.locator('#auth-modal').evaluate('(d) => d.open')
    dims = page.evaluate('''() => ({viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth})''')
    assert dims['content'] <= dims['viewport'] + 1, dims

@pytest.mark.parametrize('width,label', [(390, 'mobile'), (1280, 'desktop')])
def test_signed_in_dashboard_reflows(signed_in_page, width, label):
    """Capture the workspace using a simulated account, never live account data."""
    page = signed_in_page
    page.set_viewport_size({'width': width, 'height': 844})
    page.emulate_media(reduced_motion='reduce')
    page.goto(BASE_URL + '/dashboard.html', wait_until='domcontentloaded')
    page.locator('#search').wait_for(state='visible')
    assert page.locator('.app-shell-nav .nav-link[aria-current="page"]').inner_text().strip() == 'Dashboard'
    page.locator('#usage .kpi').first.wait_for(state='visible')
    assert page.get_by_role('heading', name='Start a workflow').is_visible()
    assert page.locator('#go').is_visible()
    assert page.locator('#history-empty').is_visible()
    assert not page.locator('#history-table-wrap').is_visible()
    assert not page.locator('#clear-history').is_visible()
    dimensions = page.evaluate('''() => ({viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth})''')
    assert dimensions['content'] <= dimensions['viewport'] + 1, dimensions
    page.screenshot(path=str(Path(__file__).resolve().parents[2] / 'redesign' / 'proposed-redesign' / 'images' / ('preview-dashboard-simulated-signed-in-' + label + '.png')), full_page=True)

@pytest.mark.parametrize('width,label', [(390, 'mobile'), (1280, 'desktop')])
def test_signed_in_research_reflows_and_tabs_work(signed_in_page, width, label):
    """Research workflows are immediately available; identity is simulated."""
    page = signed_in_page
    page.set_viewport_size({'width': width, 'height': 844})
    page.goto(BASE_URL + '/research.html', wait_until='domcontentloaded')
    page.locator('#osint-panel-batch').wait_for(state='visible')
    assert page.locator('#osint-toggle').get_attribute('aria-expanded') == 'true'
    assert page.locator('#batch-lines').is_visible()
    assert page.locator('#research-summary a').get_attribute('href') == '/dashboard.html#search'
    dimensions = page.evaluate('''() => ({viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth})''')
    assert dimensions['content'] <= dimensions['viewport'] + 1, dimensions
    page.screenshot(path=str(Path(__file__).resolve().parents[2] / 'redesign' / 'proposed-redesign' / 'images' / ('preview-research-simulated-signed-in-' + label + '.png')), full_page=True)
    page.locator('#osint-tab-batch').focus()
    page.locator('#osint-tab-batch').press('ArrowRight')
    assert page.locator('#osint-panel-diff').is_visible()
    assert page.locator('#diff-handle').input_value() == ''
    assert page.locator('#osint-tab-diff').get_attribute('aria-selected') == 'true'
    page.locator('#osint-tab-diff').press('ArrowRight')
    assert page.locator('#osint-panel-citations').is_visible()

@pytest.mark.parametrize('path', ['/terms.html', '/privacy.html'])
@pytest.mark.parametrize('width', [320, 1280])
def test_legal_contents_keyboard_navigation(page, path, width):
    page.set_viewport_size({'width': width, 'height': 844})
    page.goto(BASE_URL + path, wait_until='domcontentloaded')
    links = page.locator('.legal-contents a')
    headings = page.locator('main > section > h2')
    assert links.count() == headings.count() > 0
    for index in range(links.count()):
        link = links.nth(index)
        target = link.get_attribute('href')
        assert target == '#' + headings.nth(index).get_attribute('id')
        assert link.inner_text() == headings.nth(index).inner_text()
        link.focus()
        link.press('Enter')
        assert page.evaluate('location.hash') == target
        assert headings.nth(index).is_visible()
        position = headings.nth(index).evaluate('''element => ({
            top: element.getBoundingClientRect().top,
            navBottom: Math.max(0, document.querySelector('.topnav').getBoundingClientRect().bottom)
        })''')
        assert position['top'] >= position['navBottom'] - 1, position

@pytest.mark.parametrize('brand', ['apex', 'app', 'verify', 'osint', 'legal'])
@pytest.mark.parametrize('path', ['/terms.html', '/privacy.html'])
def test_legal_text_contrast_on_each_brand(page, brand, path):
    page.emulate_media(reduced_motion='reduce')
    page.goto(BASE_URL + path + '?brand=' + brand, wait_until='domcontentloaded')
    page.wait_for_function("brand => document.body.dataset.brand === brand", arg=brand)
    colors = page.evaluate('''() => {
      const samples = [document.querySelector('main > section p'), document.querySelector('.legal-contents a')];
      return samples.map(el => {
        let parent = el, bg;
        while (parent) {
          bg = getComputedStyle(parent).backgroundColor;
          if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') break;
          parent = parent.parentElement;
        }
        return {fg: getComputedStyle(el).color, bg};
      });
    }''')
    import re
    def luminance(value):
        channels = [int(v) / 255 for v in re.findall(r'\d+', value)[:3]]
        assert len(channels) == 3, value
        linear = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in channels]
        return sum(v * weight for v, weight in zip(linear, (.2126, .7152, .0722)))
    for color in colors:
        light, dark = sorted([luminance(color['fg']), luminance(color['bg'])], reverse=True)
        assert (light + .05) / (dark + .05) >= 4.5, (brand, color)

@pytest.mark.parametrize('width', [320, 390, 768])
@pytest.mark.parametrize('signed_in', [False, True])
def test_mobile_navigation_keyboard(page, width, signed_in):
    page.set_viewport_size({'width': width, 'height': 844})
    user = "{id:'user_e2e',firstName:'E2E'}" if signed_in else 'null'
    page.add_init_script("""window.__internal_ClerkUICtor = function(){};
      window.Clerk = {user: USER, session:null, load:()=>Promise.resolve(),
        addListener:()=>{}, openSignIn:()=>{}, openSignUp:()=>{}};
    """.replace('USER', user))
    page.goto(BASE_URL + '/dashboard.html', wait_until='domcontentloaded')
    expected = 'signed-in' if signed_in else 'signed-out'
    page.wait_for_function('state => document.documentElement.dataset.authState === state', arg=expected)
    toggle = page.locator('.navbar-toggler')
    toggle.focus()
    toggle.press('Enter')
    assert toggle.get_attribute('aria-expanded') == 'true'
    page.locator('.nav-links a').first.wait_for(state='visible', timeout=5000)
    assert page.locator('.nav-links a:visible').count() > 0
    first_link = page.locator('.nav-links a:visible').first
    first_link.focus()
    first_link.press('Escape')
    assert toggle.get_attribute('aria-expanded') == 'false'
    assert toggle.evaluate('(el) => document.activeElement === el')
    if signed_in:
        account = page.locator('.header-account')
        summary = account.locator('summary')
        summary.focus()
        summary.press('Enter')
        assert account.get_attribute('open') is not None
        account.get_by_role('link', name='My account').wait_for(state='visible')
        assert account.get_by_role('link', name='My account').is_visible()
        summary.press('Escape')
        assert account.get_attribute('open') is None
        assert summary.evaluate('(el) => document.activeElement === el')

@pytest.mark.parametrize('width', [320, 390, 600, 601, 640, 768, 991, 992])
def test_mobile_pricing_controls_do_not_overlap(page, width):
    page.set_viewport_size({'width': width, 'height': 844})
    page.goto(BASE_URL + '/pricing.html', wait_until='domcontentloaded')
    page.locator('#plans .plan').first.wait_for(state='visible')
    if width == 640:
        page.screenshot(path=str(Path(__file__).resolve().parents[2] / 'redesign' / 'proposed-redesign' / 'images' / 'preview-pricing-tablet.png'), full_page=True)
    for plan in page.locator('#plans .plan').all():
        elements = plan.locator('h3, .price, .plan-details summary, button').all()
        boxes = [element.bounding_box() for element in elements if element.is_visible()]
        for i, a in enumerate(boxes):
            for b in boxes[i + 1:]:
                overlap_x = min(a['x'] + a['width'], b['x'] + b['width']) - max(a['x'], b['x'])
                overlap_y = min(a['y'] + a['height'], b['y'] + b['height']) - max(a['y'], b['y'])
                assert overlap_x <= 1 or overlap_y <= 1, (width, a, b)

@pytest.mark.parametrize('width', [361, 390, 600])
def test_mobile_pricing_plan_rows_match_compact_reference(page, width):
    """Name, actual price and action stay in a compact row on phone widths."""
    page.set_viewport_size({'width': width, 'height': 844})
    page.goto(BASE_URL + '/pricing.html', wait_until='domcontentloaded')
    cards = page.locator('#plans .plan')
    page.locator('#plans .plan').first.wait_for(state='visible')
    assert cards.count() == 5
    for card in cards.all():
        bounds = card.bounding_box()
        price = card.locator('.price').bounding_box()
        button = card.locator('button').bounding_box()
        assert bounds['height'] <= 160, (width, bounds)
        assert button['x'] > price['x'] + price['width'] - 1, (width, price, button)
        assert button['x'] + button['width'] <= bounds['x'] + bounds['width'] - 8, (width, bounds, button)
        assert card.locator('.plan-details summary').is_visible()

@pytest.mark.parametrize('width', [320, 390])
def test_dashboard_mobile_workflows_and_dates_are_reachable(signed_in_page, width):
    page = signed_in_page
    page.set_viewport_size({'width': width, 'height': 844})
    page.goto(BASE_URL + '/dashboard.html', wait_until='domcontentloaded')
    page.locator('#search').wait_for(state='visible')
    links = page.locator('.dashboard-workflow-links a')
    assert links.count() == 2
    for link in links.all():
        box = link.bounding_box()
        assert box['width'] >= 44 and box['height'] >= 44
    # Long localized dates need room beside their separate clear buttons.
    for selector in ('#from', '#to'):
        control = page.locator(selector)
        visible = control if control.is_visible() else page.locator(selector + ' + input')
        assert visible.is_visible()
        assert visible.bounding_box()['width'] >= 160
    assert page.locator('#brand-preview').count() == 0

@pytest.mark.parametrize('path,expected', [('/', '/dashboard'), ('/?search=1', '/'), ('/?brand=legal', '/dashboard')])
def test_signed_in_home_entry_and_explicit_search(signed_in_page, path, expected):
    page = signed_in_page
    page.goto(BASE_URL + path, wait_until='commit')
    if expected == '/dashboard':
        page.wait_for_function("location.pathname.endsWith('/dashboard.html')", timeout=10000)
        assert page.locator('#search').is_visible()
        if 'brand=legal' in path:
            assert 'brand=legal' in page.url
    else:
        page.wait_for_function("document.documentElement.dataset.authState === 'signed-in'")
        assert 'search=1' in page.url
        assert page.locator('#search').is_visible()

@pytest.mark.parametrize('reduced', [False, True])
def test_account_menu_motion_and_keyboard(signed_in_page, reduced):
    page = signed_in_page
    page.set_viewport_size({'width': 390, 'height': 844})
    page.emulate_media(reduced_motion='reduce' if reduced else 'no-preference')
    page.goto(BASE_URL + '/dashboard.html', wait_until='domcontentloaded')
    page.wait_for_function("document.documentElement.dataset.authState === 'signed-in'")
    summary = page.locator('.header-account summary')
    summary.focus()
    summary.press('Enter')
    menu = page.locator('.header-account-menu')
    menu.wait_for(state='visible')
    assert menu.is_visible()
    animation = menu.evaluate('(el) => getComputedStyle(el).animationName')
    assert (animation == 'none') if reduced else (animation == 'menu-enter')
    supports_disclosure_motion = page.evaluate("CSS.supports('selector(details::details-content)') && CSS.supports('transition-behavior: allow-discrete')")
    if supports_disclosure_motion:
        duration = page.locator('.header-account').evaluate("el => getComputedStyle(el, '::details-content').transitionDuration")
        assert (duration == '0s') if reduced else ('0.16s' in duration)
    summary.press('Escape')
    menu.wait_for(state='hidden')
    assert not menu.is_visible()
    assert summary.evaluate('(el) => document.activeElement === el')

def test_signed_in_navigation_can_open_public_search(signed_in_page):
    page = signed_in_page
    page.set_viewport_size({'width': 1280, 'height': 900})
    page.goto(BASE_URL + '/', wait_until='domcontentloaded')
    page.wait_for_url('**/dashboard.html**')
    page.locator('.nav-links').get_by_role('link', name='Search', exact=True).click()
    page.wait_for_url('**/?search=1')
    assert page.locator('#search').is_visible()

@pytest.mark.parametrize('width', [320, 390, 1280])
def test_not_found_search_recovery_keyboard(page, width):
    page.set_viewport_size({'width': width, 'height': 844})
    page.add_init_script("window.__internal_ClerkUICtor = function(){}; window.Clerk = {user:null, session:null, load:()=>Promise.resolve(), addListener:()=>{}, openSignIn:()=>{}, openSignUp:()=>{}};")
    page.goto(BASE_URL + '/404.html', wait_until='domcontentloaded')
    link = page.get_by_role('link', name='Search the archive', exact=True)
    box = link.bounding_box()
    assert box['width'] >= 44 and box['height'] >= 44
    link.focus()
    link.press('Enter')
    page.wait_for_url('**/?search=1')
    assert page.locator('#search').is_visible()

@pytest.mark.parametrize('path,name', PAGES)
@pytest.mark.parametrize('zoomed', [False, True])
def test_small_viewport_and_enlarged_text_reflow(page, path, name, zoomed):
    # CSS zoom at 640px approximates a 200% browser zoom's 320px layout
    # viewport; this supplements, not replaces, real browser zoom testing.
    page.set_viewport_size({'width': 640 if zoomed else 320, 'height': 844})
    page.emulate_media(reduced_motion='reduce')
    page.add_init_script("window.__internal_ClerkUICtor = function(){}; window.Clerk = {user:null, session:null, load:()=>Promise.resolve(), addListener:()=>{}, openSignIn:()=>{}, openSignUp:()=>{}};")
    page.goto(BASE_URL + path, wait_until='domcontentloaded')
    page.locator('h1').first.wait_for(state='visible')
    if zoomed:
        page.add_style_tag(content='body { zoom: 2; }')
    dims = page.evaluate("() => ({viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth})")
    if dims['content'] > dims['viewport'] + 1:
        overflow = page.evaluate("() => Array.from(document.querySelectorAll('body *')).filter(el => { const r=el.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).slice(0, 12).map(el => ({tag:el.tagName, id:el.id, cls:el.className, right:Math.round(el.getBoundingClientRect().right)}))")
        pytest.fail(str((name, zoomed, dims, overflow)))
    assert page.locator('main').count() == 1

@pytest.mark.parametrize('width', [320, 640, 768, 991])
def test_pricing_comparison_keyboard_scroll_when_needed(page, width):
    page.set_viewport_size({'width': width, 'height': 844})
    page.goto(BASE_URL + '/pricing.html', wait_until='domcontentloaded')
    region = page.locator('#compare .table-responsive')
    page.locator('#chart tbody tr').first.wait_for(state='visible')
    overflow = region.evaluate('(el) => el.scrollWidth > el.clientWidth + 1')
    if overflow:
        assert page.locator('#compare .v5-swipe').is_visible()
        region.focus()
        for _ in range(5):
            region.press('ArrowRight')
        page.wait_for_function("document.querySelector('#compare .table-responsive').scrollLeft > 0")

@pytest.mark.parametrize('brand', ['apex', 'app', 'verify', 'osint', 'legal'])
@pytest.mark.parametrize('path,selector', [('/', '#go'), ('/pricing.html', '#plans .btn-primary'), ('/research.html', '[data-auth-guest] [data-auth-signin]')])
def test_primary_action_contrast_across_brands(page, brand, path, selector):
    """Visible primary-button text should remain legible in each configured palette."""
    import re
    page.set_viewport_size({'width': 390, 'height': 844})
    page.add_init_script("window.__internal_ClerkUICtor = function(){}; window.Clerk = {user:null, session:null, load:()=>Promise.resolve(), addListener:()=>{}, openSignIn:()=>{}, openSignUp:()=>{}};")
    page.goto(BASE_URL + path + '?brand=' + brand, wait_until='domcontentloaded')
    page.wait_for_function("brand => document.body.dataset.brand === brand", arg=brand)
    button = page.locator(selector).first
    button.wait_for(state='visible')
    colors = button.evaluate("el => ({fg: getComputedStyle(el).color, bg: getComputedStyle(el).backgroundColor})")
    def luminance(value):
        channels = [int(v) / 255 for v in re.findall(r'\d+', value)[:3]]
        assert len(channels) == 3, value
        linear = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in channels]
        return sum(v * weight for v, weight in zip(linear, (.2126, .7152, .0722)))
    light, dark = sorted([luminance(colors['fg']), luminance(colors['bg'])], reverse=True)
    assert (light + .05) / (dark + .05) >= 4.5, (brand, path, colors)

@pytest.mark.parametrize('width', [320, 390, 1280])
def test_homepage_is_focused_free_search(page, width):
    page.set_viewport_size({'width': width, 'height': 844})
    page.add_init_script("window.__internal_ClerkUICtor = function(){}; window.Clerk = {user:null, session:null, load:()=>Promise.resolve(), addListener:()=>{}, openSignIn:()=>{}, openSignUp:()=>{}};")
    page.goto(BASE_URL + '/?search=1', wait_until='domcontentloaded')
    page.wait_for_function("document.documentElement.dataset.authState === 'signed-out'")
    assert page.locator('main > section').count() == 1
    assert page.locator('main > aside.home-sample').count() == 0
    assert page.locator('#homeAccordion').count() == 0
    assert page.locator('#network').is_visible() and page.locator('#handle').is_visible()
    assert page.locator('#go').is_visible()
    assert page.locator('.footer-links a[href="/sample.html"]').count() == 1
    assert page.locator('#stab-url').is_hidden() and page.locator('#stab-keyword').is_hidden()

@pytest.mark.parametrize('width', [320, 390, 1280])
@pytest.mark.parametrize('target', ['Terms', 'Privacy'])
def test_footer_legal_links_keyboard_and_touch(page, width, target):
    page.set_viewport_size({'width': width, 'height': 844})
    page.add_init_script("window.__internal_ClerkUICtor = function(){}; window.Clerk = {user:null, session:null, load:()=>Promise.resolve(), addListener:()=>{}, openSignIn:()=>{}, openSignUp:()=>{}};")
    page.goto(BASE_URL + '/?search=1', wait_until='domcontentloaded')
    link = page.locator('.site-footer').get_by_role('link', name=target, exact=True)
    assert link.bounding_box()['height'] >= 44
    link.focus()
    assert link.evaluate('(el) => document.activeElement === el')
    link.press('Enter')
    page.wait_for_url('**/' + target.lower() + '.html')
    assert page.locator('main').is_visible()

@pytest.mark.parametrize('width', [320, 390, 1280])
def test_account_menu_opens_dashboard_sections(signed_in_page, width):
    page = signed_in_page
    page.set_viewport_size({'width': width, 'height': 844})
    page.emulate_media(reduced_motion='reduce')
    page.goto(BASE_URL + '/dashboard.html', wait_until='domcontentloaded')
    page.wait_for_function("document.documentElement.dataset.authState === 'signed-in'")
    panel = page.locator('#account-panel')
    page.wait_for_function("!document.getElementById('account-panel').open")
    assert not page.locator('#account-card').is_visible()
    page.locator('.header-account summary').click()
    page.locator('.header-account-menu').get_by_role('link', name='Billing', exact=True).click()
    page.wait_for_url('**#billing-card')
    assert panel.get_attribute('open') is not None
    assert page.locator('#billing-card').is_visible()
    assert page.locator('.header-account').get_attribute('open') is None
    page.wait_for_function("document.activeElement.id === 'billing-card'")
    if width in (390, 1280):
        if page.locator('.header-account').get_attribute('open') is not None:
            page.locator('.header-account summary').click()
        page.evaluate('window.scrollTo(0, 0)')
        label = 'mobile' if width == 390 else 'desktop'
        page.screenshot(path=str(Path(__file__).resolve().parents[2] / 'redesign' / 'proposed-redesign' / 'images' / ('preview-dashboard-account-open-simulated-' + label + '.png')), full_page=True)
    panel.locator('summary').click()
    assert panel.get_attribute('open') is None
    page.evaluate("document.documentElement.setAttribute('data-auth-state', 'signed-in')")
    page.wait_for_timeout(50)
    assert panel.get_attribute('open') is None
    # Reopening the already-selected fragment must also reveal the content.
    page.locator('.header-account summary').click()
    page.locator('.header-account-menu').get_by_role('link', name='Billing', exact=True).click()
    assert panel.get_attribute('open') is not None
    assert page.locator('#billing-card').is_visible()
    page.goto(BASE_URL + '/dashboard.html#account-card', wait_until='domcontentloaded')
    page.wait_for_function("document.documentElement.dataset.authState === 'signed-in'")
    assert panel.get_attribute('open') is not None
    assert page.locator('#account-card').is_visible()

@pytest.mark.parametrize('width', [320, 1280])
def test_account_menu_keyboard_focus_handoff(signed_in_page, width):
    page = signed_in_page
    page.set_viewport_size({'width': width, 'height': 844})
    page.emulate_media(reduced_motion='reduce')
    page.goto(BASE_URL + '/dashboard.html', wait_until='domcontentloaded')
    page.wait_for_function("document.documentElement.dataset.authState === 'signed-in'")
    summary = page.locator('.header-account summary')
    summary.focus()
    summary.press('Enter')
    link = page.locator('.header-account-menu').get_by_role('link', name='My account', exact=True)
    link.wait_for(state='visible')
    link.focus()
    link.press('Enter')
    page.wait_for_url('**#account-card')
    page.wait_for_function("document.activeElement.id === 'account-card'")
    assert page.locator('#account-card').is_visible()
    assert page.locator('.header-account').get_attribute('open') is None
    page.evaluate('window.scrollTo(0, 0)')
    label = 'mobile' if width == 320 else 'desktop'
    page.screenshot(path=str(Path(__file__).resolve().parents[2] / 'redesign' / 'proposed-redesign' / 'images' / ('preview-dashboard-account-focus-simulated-' + label + '.png')), full_page=True)

@pytest.mark.parametrize('width', [320, 390, 1280])
def test_sample_report_order_and_context(page, width):
    page.set_viewport_size({'width': width, 'height': 844})
    page.goto(BASE_URL + '/sample.html', wait_until='domcontentloaded')
    labels = page.locator('main > section').evaluate_all("els => els.map(el => el.getAttribute('aria-label'))")
    assert labels == ['Report summary', 'Capture timeline', 'Networks checked',
                      'Deleted, live and unknown', 'Evidence pack contents',
                      'Run your own search', 'Ethics and honest limits']
    assert 'NOT a live result' in page.locator('header').inner_text()
    assert 'not checked live' in page.locator('[aria-label="Capture timeline"]').inner_text().lower()
    if width >= 992:
        summary = page.locator('[aria-label="Report summary"]').bounding_box()
        coverage = page.locator('[aria-label="Networks checked"]').bounding_box()
        assert coverage['x'] >= summary['x'] + summary['width']
        assert abs(coverage['y'] - summary['y']) <= 1
    else:
        summary = page.locator('[aria-label="Report summary"]').bounding_box()
        timeline = page.locator('[aria-label="Capture timeline"]').bounding_box()
        assert timeline['y'] >= summary['y'] + summary['height']
