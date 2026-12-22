from pathlib import Path
W = Path(__file__).parent.parent / "web"
def read(p): return (W/p).read_text()
def test_pricing_no_debug_and_prod_provider_lock():
    t = read("pricing-ui.js")
    assert "Seller test" not in t and "?checkout=stripe" not in t
    # #139: no checkout override at all — provider is config-fixed.
    assert 'q.get("checkout")' not in t and 'q.get("ab")' not in t
    assert "return cfg.CHECKOUT.provider;" in t
def test_tab_switch_clears_status_and_keyword_error():
    assert 'st.textContent = ""' in read("results-tabs.js")
    assert "Enter a keyword to search post text" in read("console.js")
def test_research_filter_hidden_and_labelled():
    assert ".research-filter[hidden]{display:none}" in read("site.css")
    assert '<label class="form-label" for="source">Source filter</label>' in read("research.html")
    assert "Free: 1 · Starter: 10" in read("research.html")
def test_stale_copy_and_dialog_link_and_status_labels():
    assert "Paddle as the alternative" not in read("trust.html")
    assert "Built, not yet live" not in read("guides/changelog-v1-2-to-v1-5/index.html")
    assert "Pricing page" in read("evidence-pack.js")
    assert "Archived · not checked live" in read("render-rows.js")
