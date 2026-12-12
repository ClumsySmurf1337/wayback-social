"""Design-system token tests for web/site.css.

The UI Brand Migration Pack v2 gives each subdomain a full palette
(apex bright indigo on light; app/verify/osint/legal dark). These
tests pin the exact pack tokens, the legacy-var mapping onto them,
WCAG AA contrast (including the derived color-mix values), the 3px
focus ring, reduced-motion handling, and >=40px touch targets, so a
palette edit that breaks accessibility fails loudly. No network.
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSS = (ROOT / "web" / "site.css").read_text()
# Strip comments so prose mentions never satisfy an assertion.
CODE = re.sub(r"/\*.*?\*/", "", CSS, flags=re.S)

# Exact pack tokens: brand-packs/<brand>/tokens.css in the v2 pack.
BRANDS = {
    "apex": {  # ArchiveCheck — bright indigo, light
        "bg": "#f5f6fa", "surface": "#ffffff", "accent": "#454cd0",
        "ink": "#ffffff", "text": "#202c44", "muted": "#526078",
        "scheme": "light",
    },
    "app": {  # DeletedProof — navy/teal dark
        "bg": "#0b111c", "surface": "#131d2c", "accent": "#53dacb",
        "ink": "#092d29", "text": "#e8f0f7", "muted": "#a5b6c9",
        "scheme": "dark",
    },
    "verify": {  # HandleHistory — ocean dark
        "bg": "#0b1727", "surface": "#14243a", "accent": "#91c5ff",
        "ink": "#10233e", "text": "#eff6ff", "muted": "#b1c4dc",
        "scheme": "dark",
    },
    "osint": {  # PostTrace — plum dark
        "bg": "#191423", "surface": "#241e31", "accent": "#d1adff",
        "ink": "#291a40", "text": "#f4eefc", "muted": "#c4b7d4",
        "scheme": "dark",
    },
    "legal": {  # PastProof — graphite/olive/amber dark
        "bg": "#191b1a", "surface": "#242925", "accent": "#e3b66c",
        "ink": "#30220d", "text": "#e4e7de", "muted": "#b0b9a8",
        "scheme": "dark",
    },
}


def _block(selector_pattern):
    """Return the declaration body of the first rule matching the pattern."""
    m = re.search(selector_pattern + r"\s*\{([^}]*)\}", CODE)
    assert m, f"no rule matching {selector_pattern!r}"
    return m.group(1)


def _brand_block(key):
    # branding.js stamps data-brand on <body>; the pack writes
    # :root[data-brand=...]. Both selectors must carry the tokens so
    # the palette applies wherever the attribute lands (and the body
    # block overrides any inherited inline --brand-accent from :root).
    body = _block(r':root\[data-brand="%s"\],body\[data-brand="%s"\]' % (key, key))
    return body


def test_all_five_brand_token_blocks_exact():
    for key, tokens in BRANDS.items():
        block = _brand_block(key) if key != "apex" else _block(
            r':root,:root\[data-brand="apex"\],body\[data-brand="apex"\]')
        for name in ("bg", "surface", "accent", "ink", "text", "muted"):
            assert f"--brand-{name}:{tokens[name]}" in block, (key, name)
        assert f"color-scheme:{tokens['scheme']}" in block, key


def test_apex_is_the_default_root_palette():
    # No data-brand (pre-JS paint, unknown host) must be apex light,
    # never the old shared dark theme.
    block = _block(r':root,:root\[data-brand="apex"\],body\[data-brand="apex"\]')
    assert "--brand-bg:#f5f6fa" in block
    assert "color-scheme:light" in block


def test_legacy_vars_map_onto_brand_tokens():
    # Mapping is scoped to :root AND body: var() resolves where the
    # property is declared, so :root-only would freeze apex values.
    block = _block(r":root,body")
    for decl in (
        "--bg:var(--brand-bg)", "--bg2:var(--brand-bg)",
        "--card:var(--brand-surface)", "--text:var(--brand-text)",
        "--muted:var(--brand-muted)", "--faint:var(--brand-muted)",
        "--accent:var(--brand-accent)", "--brand:var(--brand-accent)",
        "--ink:var(--brand-ink)",
    ):
        assert decl in block, decl
    # Derived surfaces/borders come from mixes of the brand tokens,
    # not per-brand hardcoded hexes.
    assert "--card2:color-mix(in srgb,var(--brand-text) 5%,var(--brand-surface))" in block
    assert "--line-strong:color-mix(in srgb,var(--brand-muted) 75%,var(--brand-surface))" in block


def test_no_legacy_dark_theme_hexes_left():
    for old in ("#0b0e1a", "#0f1220", "#151a2e", "#1a2038", "#262e4d",
                "#eef0ff", "#9aa3c7", "#6b7396", "#7c8cff", "#8b9aff",
                "#1f9d63", "rgba(11,14,26", "rgba(124,140,255"):
        assert old not in CODE.lower(), old


def test_ink_text_on_accent_surfaces():
    # Anything filled with the accent takes ink text (white only on
    # apex, dark ink on the four dark brands) — never hardcoded #fff.
    for pattern in (
        r"\.btn\{[^}]*background:var\(--brand\);color:var\(--ink\)",
        r'button\[aria-selected="true"\][^{]*\{[^}]*background:var\(--brand\);color:var\(--ink\)',
        r'button\[aria-pressed="true"\]\{background:var\(--brand\);color:var\(--ink\)',
        r"\.badge\{[^}]*background:var\(--accent\);color:var\(--ink\)",
        r"\.cl-formButtonPrimary\{background:var\(--brand\) !important;"
        r"color:var\(--ink\) !important\}",
        r"\.flatpickr-day\.selected\{background:var\(--brand\);"
        r"border-color:var\(--brand\);color:var\(--ink\)\}",
    ):
        assert re.search(pattern, CODE), pattern


def test_focus_visible_3px_ring():
    assert re.search(
        r":focus-visible\{outline:3px solid var\(--brand-accent\)", CODE)
    # Form fields keep the ring too (no outline:none anywhere).
    assert "outline:none" not in CODE
    assert re.search(r"input:focus-visible[^{]*\{[^}]*outline:3px solid", CODE)


def test_reduced_motion_disables_animation_and_transition():
    block = _block(r"@media\(prefers-reduced-motion:reduce\)\s*\{[^}]*"
                   r"\*,\*::before,\*::after")
    assert "animation:none !important" in block
    assert "transition:none !important" in block
    assert "scroll-behavior:auto" in CODE


def test_touch_targets_at_least_40px():
    assert re.search(r"button\{[^}]*min-height:44px", CODE)
    assert re.search(r"\.nav-links a\{[^}]*min-height:40px", CODE)
    assert re.search(r"\.nav-signin\{[^}]*min-height:40px", CODE)
    assert re.search(r"\.search-tabs button[^{]*\{[^}]*min-height:40px", CODE)
    assert re.search(r"\.facet-chips button\{[^}]*min-height:40px", CODE)
    assert re.search(r"\.period-toggle button\{[^}]*min-height:44px", CODE)


def test_no_fixed_widths_that_overflow_320px():
    # The one wide table (#results) is gated behind min-width:721px
    # and restacks below it; selects/dialogs/toasts cap at viewport.
    assert "min-width:min(220px,100%)" in CODE
    assert "max-width:min(420px,calc(100vw - 32px))" in CODE
    assert "minmax(min(200px,100%),1fr)" in CODE
    assert re.search(r"@media\(min-width:721px\)\{\s*#results\{min-width:680px\}", CODE)


# --- WCAG contrast, computed from the pinned hexes above ---

def _rgb(hex_color):
    h = hex_color.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def _lum(rgb):
    def chan(c):
        c = c / 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (chan(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def _contrast(a, b):
    la, lb = sorted((_lum(a), _lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def _mix(a, b, pct_a):
    """color-mix(in srgb, a pct%, b) as an rgb tuple."""
    return tuple(round(x * pct_a + y * (1 - pct_a)) for x, y in zip(a, b))


def test_wcag_aa_text_contrast_every_brand():
    for key, t in BRANDS.items():
        bg, surf = _rgb(t["bg"]), _rgb(t["surface"])
        # card2 = text 5% into surface (card/plan gradient top,
        # nav/tab hover). Muted text sits on all three.
        card2 = _mix(_rgb(t["text"]), surf, 0.05)
        for fg_name in ("text", "muted", "accent"):
            for bg_name, bg_rgb in (("bg", bg), ("surface", surf),
                                    ("card2", card2)):
                ratio = _contrast(_rgb(t[fg_name]), bg_rgb)
                assert ratio >= 4.5, (key, fg_name, bg_name, round(ratio, 2))
        # Ink on accent (buttons, selected tabs/chips, badge, Clerk),
        # and ink on the hover accent (text 15% into accent).
        assert _contrast(_rgb(t["ink"]), _rgb(t["accent"])) >= 4.5, key
        hover = _mix(_rgb(t["text"]), _rgb(t["accent"]), 0.15)
        assert _contrast(_rgb(t["ink"]), hover) >= 4.5, (key, "hover")
        # Accent text on accent-soft (pressed preset buttons).
        soft = _mix(_rgb(t["accent"]), surf, 0.12)
        assert _contrast(_rgb(t["accent"]), soft) >= 4.5, (key, "soft")


def test_wcag_nontext_contrast_for_control_borders():
    # --line-strong (muted 75% into surface) bounds inputs, secondary
    # buttons, unselected tabs/chips: WCAG 1.4.11 wants >= 3:1
    # against both adjacent backgrounds.
    for key, t in BRANDS.items():
        line = _mix(_rgb(t["muted"]), _rgb(t["surface"]), 0.75)
        for bg_name in ("bg", "surface"):
            ratio = _contrast(line, _rgb(t[bg_name]))
            assert ratio >= 3.0, (key, bg_name, round(ratio, 2))
        # Focus ring / accent fills against bg and surface.
        for bg_name in ("bg", "surface"):
            ratio = _contrast(_rgb(t["accent"]), _rgb(t[bg_name]))
            assert ratio >= 3.0, (key, "accent", bg_name, round(ratio, 2))
