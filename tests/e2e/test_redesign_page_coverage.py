"""Local responsive smoke checks and review images; no live data or checkout."""
from pathlib import Path
import pytest
from conftest import BASE_URL

PAGES = [('/', 'home'), ('/pricing.html', 'pricing'), ('/dashboard.html', 'dashboard-guest'),
         ('/sample.html', 'sample'), ('/research.html', 'research'), ('/guides/', 'guides'),
         ('/trust.html', 'trust'), ('/terms.html', 'terms'), ('/privacy.html', 'privacy'),
         ('/404.html', '404')]
GUIDES = sorted((Path(__file__).resolve().parents[2] / 'web' / 'guides').glob('*/index.html'))
PAGES += [('/guides/' + guide.parent.name + '/', 'guide-' + guide.parent.name) for guide in GUIDES]

@pytest.mark.parametrize('width,label', [(390, 'mobile'), (1280, 'desktop')])
@pytest.mark.parametrize('path,name', PAGES)
def test_page_reflows(page, path, name, width, label):
    page.set_viewport_size({'width': width, 'height': 844})
    page.add_init_script("window.__internal_ClerkUICtor = function(){}; window.Clerk = {user:null, session:null, load:()=>Promise.resolve(), addListener:()=>{}, openSignIn:()=>{}, openSignUp:()=>{}};")
    page.goto(BASE_URL + path, wait_until='domcontentloaded')
    page.locator('h1').first.wait_for(state='visible')
    if name in ('dashboard-guest', 'research'):
        page.wait_for_function("['signed-out', 'unconfigured'].includes(document.documentElement.getAttribute('data-auth-state'))", timeout=15000)
    assert page.locator('main').count() == 1
    page.screenshot(path=str(Path(__file__).resolve().parents[2] / 'redesign' / 'proposed-redesign' / 'images' / ('preview-' + name + '-' + label + '.png')), full_page=True)
    dimensions = page.evaluate('''() => ({viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth})''')
    assert dimensions['content'] <= dimensions['viewport'] + 1, dimensions

@pytest.mark.parametrize('width,label', [(390, 'mobile'), (1280, 'desktop')])
def test_signed_in_dashboard_reflows(signed_in_page, width, label):
    """Capture the workspace using a simulated account, never live account data."""
    page = signed_in_page
    page.set_viewport_size({'width': width, 'height': 844})
    page.emulate_media(reduced_motion='reduce')
    page.goto(BASE_URL + '/dashboard.html', wait_until='domcontentloaded')
    page.locator('#search').wait_for(state='visible')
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
        assert account.get_by_role('link', name='My account').is_visible()
        summary.press('Escape')
        assert account.get_attribute('open') is None
        assert summary.evaluate('(el) => document.activeElement === el')
