"""Pricing, checkout switching, SEO and mobile-layout tests.

Since the 2026-11-27 layout split, pricing lives on its own page
(/pricing.html) with a billing-period toggle: Monthly is the
default (subscriptions are the main model), Annual is 2 months
free, One-time shows the packs that work today (6 cards, real
Stripe links). The checkout tests run in the one-time view, where
the provider note and the data-plan buttons live; the subscription
view has its own test below. The SEO test stays on the homepage,
which still carries the SoftwareApplication JSON-LD.
"""
import json

import pytest

from conftest import BASE_URL, _is_live, goto, shot


def goto_pricing(page, query=""):
    """Pricing page on BASE_URL (local static server or live site)
    with the plan cards rendered."""
    goto(page, "/pricing.html" + query, wait="#plans .plan")


def show_onetime(page):
    """Switch to the One-time tab and wait for the 6 one-time cards."""
    page.click('[data-period="onetime"]')
    page.wait_for_function(
        "document.querySelectorAll('#plans .plan').length === 6",
        timeout=10_000)


def show_monthly(page):
    page.click('[data-period="monthly"]')
    page.wait_for_function(
        "document.querySelectorAll('#plans .plan').length === 5",
        timeout=10_000)


def show_annual(page):
    page.click('[data-period="annual"]')
    page.wait_for_function(
        "document.querySelectorAll('#plans .plan').length === 5",
        timeout=10_000)


def plans_note(page):
    return page.locator("#plans").locator(
        "xpath=following-sibling::p").first.inner_text()


def test_pricing_cards_render_launch_prices(page):
    goto_pricing(page)
    show_onetime(page)
    cards = page.locator("#plans .plan")
    assert cards.count() == 6, f"expected 6 pricing cards, got {cards.count()}"
    text = page.locator("#plans").inner_text()
    for price in ("$0", "$9", "$19", "$49", "$59", "$15"):
        assert price in text, f"{price} missing from pricing cards: {text[:400]}"
    # Launch prices show the struck-through regular prices.
    for regular in ("$19", "$29", "$99", "$147"):
        assert regular in text, f"regular price {regular} missing: {text[:400]}"
    assert "Launch pricing" in page.locator("#launch-note").inner_text()
    shot(page, "pricing.png")


def test_subscription_period_default_monthly(page):
    """Monthly is the default period (subscriptions are the main
    model); Annual is 2 months free; the Bundle card stays a real
    one-time purchase in both subscription views."""
    goto_pricing(page)
    cards = page.locator("#plans .plan")
    assert cards.count() == 5, f"expected 5 subscription cards, got {cards.count()}"
    text = page.locator("#plans").inner_text()
    for price in ("$0", "$9", "$19", "$49", "$59"):
        assert price in text, f"{price} missing from monthly cards: {text[:400]}"
    # Subscriptions are built (#33): on a preview/local host the
    # buttons open Stripe TEST checkout and the note says so.
    assert "test checkout" in plans_note(page)
    show_annual(page)
    text = page.locator("#plans").inner_text()
    for price in ("$90", "$190", "$490"):
        assert price in text, f"{price} missing from annual cards: {text[:400]}"
    show_onetime(page)
    assert page.locator("#plans .plan").count() == 6


def test_trial_strip_present_with_disabled_buttons(page):
    """Issue #34 passes are built: on a preview/local host the strip
    buttons are live (trial sign-in prompt + Stripe test checkout);
    production hosts keep them disabled until live links exist."""
    goto_pricing(page)
    strip = page.locator(".trial-strip")
    strip.locator("summary").click()
    assert "7-day free trial" in strip.inner_text()
    for label in ("$0.50", "$1", "$5"):
        assert label in strip.inner_text(), strip.inner_text()[:300]
    assert strip.locator("button:disabled").count() == 0
    assert "no card" in strip.inner_text().lower()


def test_feature_chart(page):
    goto_pricing(page)
    rows = page.locator("#chart tbody tr")
    expected = page.evaluate("window.WAYBACK_SOCIAL_CONFIG.FEATURE_CHART.length")
    assert rows.count() == expected
    text = page.locator("#chart").text_content()
    assert "Evidence-pack reports included" in text
    # Studio evidence cell must be the finite pack (10), never "unlimited".
    studio_cell = page.locator(
        "#chart tbody tr:has-text('Evidence-pack reports included') td"
    ).nth(3).inner_text()
    assert studio_cell.strip() == "10", studio_cell
    assert "unlimited" not in text.lower()


def test_checkout_default_is_stripe(page):
    # Stripe became the live default (Track N, 2026-11-27); Paddle is
    # the alternative via ?checkout=paddle. (This test was
    # test_checkout_default_is_paddle before the Stripe-live change.)
    # The provider note lives in the one-time view.
    goto_pricing(page)
    show_onetime(page)
    note = plans_note(page)
    assert "Stripe" in note, note


def test_checkout_param_switches_provider(page):
    goto_pricing(page, "?checkout=stripe")
    show_onetime(page)
    note = plans_note(page)
    assert "Stripe" in note, note
    goto_pricing(page, "?checkout=gumroad")
    show_onetime(page)
    note = plans_note(page)
    assert "Gumroad" in note, note


def test_checkout_ab_split_is_sticky(page):
    goto_pricing(page, "?ab=paddle-stripe")
    show_onetime(page)
    note1 = plans_note(page)
    prov1 = "Paddle" if "Paddle" in note1 else ("Stripe" if "Stripe" in note1 else None)
    assert prov1 in ("Paddle", "Stripe"), note1
    page.reload()
    page.wait_for_selector("#plans .plan")
    show_onetime(page)
    note2 = plans_note(page)
    assert prov1 in note2, f"A/B pick not sticky within session: {note1!r} -> {note2!r}"


def test_buy_placeholder_shows_not_connected_dialog(signed_in_page):
    page = signed_in_page
    # The placeholder dialog only exists for the UNCONNECTED provider.
    # The default is now live Stripe (real checkout popup), so the
    # test must run under ?checkout=paddle — the Paddle links are still
    # REPLACE_* placeholders and must show the dialog, never navigate.
    # The buy buttons live in the one-time view.
    goto_pricing(page, "?checkout=paddle")
    show_onetime(page)
    opened = []

    def _on_popup(popup):
        opened.append(popup.url)

    page.on("popup", _on_popup)
    page.click('[data-plan="pro"]')
    page.wait_for_timeout(1500)
    assert not opened, f"buy opened a popup to {opened} — placeholder must not navigate"
    # <dialog> opened with showModal: check it is open, not just in the DOM.
    assert page.evaluate("document.getElementById('dlg').open") is True
    dlg = page.locator("#dlg")
    assert "not connected yet" in dlg.locator("#dlgTitle").inner_text().lower(), dlg.inner_text()
    body = dlg.locator("#dlgBody").inner_text()
    assert "Pro Pack" in body and "Paddle" in body, body


@pytest.mark.parametrize('period', ['monthly', 'onetime'])
def test_free_plan_opens_search(page, period):
    goto_pricing(page)
    if period == 'onetime':
        show_onetime(page)
    page.click('[data-plan="free"]' if period == 'onetime' else '[data-sub-plan="free"]')
    page.wait_for_url("**/#search")
    assert page.locator("#search").is_visible()


def test_lemon_is_never_a_working_checkout(signed_in_page):
    """?checkout=lemon must surface the closure warning, never a buy flow."""
    page = signed_in_page
    goto_pricing(page, "?checkout=lemon")
    show_onetime(page)
    note = plans_note(page)
    assert "closed" in note.lower(), note
    page.click('[data-plan="pro"]')
    dlg = page.locator("#dlg")
    assert "not connected yet" in dlg.locator("#dlgTitle").inner_text().lower()


def test_seo_tags_and_files(page, browser):
    goto(page)
    # Title is hostname-branded (ArchiveCheck on apex/localhost);
    # every brand title still names the job: finding deleted posts.
    assert "deleted" in page.title().lower(), page.title()
    desc = page.locator('meta[name="description"]').get_attribute("content")
    assert desc and len(desc) > 40, desc
    assert page.locator('meta[property="og:title"]').count() == 1
    assert page.locator('meta[name="twitter:card"]').count() == 1
    ld = page.locator('script[type="application/ld+json"]').inner_text()
    data = json.loads(ld)
    assert data["@type"] == "SoftwareApplication"
    assert len(data["offers"]) == 6, data["offers"]
    assert {o["price"] for o in data["offers"]} == {"0", "9", "19", "49", "59", "15"}
    # Fetch the files from the loaded page (same-origin fetch), not
    # via a separate APIRequestContext: in this sandbox the request
    # context's fresh connections through the test-only CONNECT
    # forwarder get reset (ECONNRESET) while the page's own fetches
    # succeed every time. The assertion is the same — the files must
    # return 200 with the right content — through the browser path a
    # real visitor uses.
    def _fetch(path):
        return page.evaluate(
            """async (p) => {
                const r = await fetch(p);
                return {status: r.status, text: await r.text()};
            }""",
            path,
        )

    robots = _fetch("/robots.txt")
    assert robots["status"] == 200, f"/robots.txt -> {robots['status']}"
    assert "User-agent" in robots["text"]
    sitemap = _fetch("/sitemap.xml")
    assert sitemap["status"] == 200, f"/sitemap.xml -> {sitemap['status']}"
    # Canonical host follows the deployed version: the sitemap lists
    # deletedproof.northforgelabs.dev since the canonical decision
    # (option b, 2026-11-27). The live v1.3 build still lists
    # wayback-social.pages.dev and the pre-retarget tree listed
    # deletedproof.pages.dev — both are accepted until the batched
    # push lands, after which the live copy will say
    # deletedproof.northforgelabs.dev.
    assert "<urlset" in sitemap["text"] and (
        "deletedproof.northforgelabs.dev" in sitemap["text"]
        or "deletedproof.pages.dev" in sitemap["text"]
        or "wayback-social.pages.dev" in sitemap["text"]
    ), sitemap["text"][:300]


def test_mobile_no_horizontal_overflow(browser):
    ctx = browser.new_context(viewport={"width": 390, "height": 844},
                              ignore_https_errors=_is_live())
    pg = ctx.new_page()
    pg.goto(BASE_URL + "/pricing.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#plans .plan")
    show_onetime(pg)
    overflow = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    assert overflow <= 1, f"horizontal overflow at 390px: {overflow}px"
    # Pricing cards stack vertically on mobile.
    boxes = [el.bounding_box() for el in pg.locator("#plans .plan").all()]
    assert len(boxes) == 6
    assert all(b and b["width"] <= 391 for b in boxes), boxes
    pg.screenshot(path="tests/e2e/screenshots/pricing-mobile.png", full_page=True)
    ctx.close()


@pytest.mark.parametrize("width", [320, 390])
@pytest.mark.parametrize("period", ["monthly", "annual", "onetime"])
def test_compact_plan_cards_fit_phone_viewport(page, width, period):
    page.set_viewport_size({"width": width, "height": 844})
    goto_pricing(page)
    page.locator(f'[data-period="{period}"]').click()
    page.wait_for_function("document.querySelectorAll('#plans .plan').length >= 5")
    for card in page.locator("#plans .plan").all():
        box = card.bounding_box()
        assert box["x"] >= 0 and box["x"] + box["width"] <= width + 1
        title = card.locator("h3").bounding_box()
        price = card.locator(".price").bounding_box()
        assert title["x"] + title["width"] <= price["x"] + 1, (period, width, title, price)
        assert card.locator("button").is_visible()


def test_mobile_comparison_scrolls_by_keyboard(page):
    page.set_viewport_size({"width": 320, "height": 844})
    goto_pricing(page)
    region = page.get_by_role("region", name="Plan feature comparison; scroll horizontally to see all plans")
    region.scroll_into_view_if_needed()
    region.focus()
    assert region.evaluate("el => document.activeElement === el")
    region.press("ArrowRight")
    page.wait_for_function("document.querySelector('#compare [role=region]').scrollLeft > 0", timeout=3000)
