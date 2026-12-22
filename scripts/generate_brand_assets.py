"""Generate per-brand favicon SVGs + 1200x630 OG PNGs/SVGs from brands.json.

Run: python3 scripts/generate_brand_assets.py
Outputs web/favicon-<key>.svg, web/og-<key>.png and web/og-<key>.svg
for all five brands. OG PNGs are binary: they must be included in a
push that supports binaries (the UTF-8 push-files route cannot carry
them). The og-<key>.svg twin (#135) is plain text with the same layout,
so the /og-<key>.svg route can ride any push; it is self-contained
(no external refs) and verified by scripts/quality_20261217_run.py.
Use --og-svg-only to regenerate just the SVGs without touching the
favicon SVGs or OG PNGs.
"""
from __future__ import annotations

import json
import sys
import textwrap
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"


def initials(name: str) -> str:
    caps = [c for c in name if c.isupper()]
    return "".join(caps[:2]) or name[:1]


def favicon_svg(brand: dict) -> str:
    t = brand["theme"]
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
        f'<rect width="64" height="64" rx="14" fill="{t["bg"]}"/>'
        f'<rect x="4" y="4" width="56" height="56" rx="11" fill="none" '
        f'stroke="{t["accent"]}" stroke-width="4"/>'
        f'<text x="32" y="42" font-family="Arial,sans-serif" font-size="24" '
        f'font-weight="700" text-anchor="middle" fill="{t["accent"]}">'
        f'{initials(brand["name"])}</text></svg>\n'
    )


def og_png(brand: dict, out: Path) -> None:
    from PIL import Image, ImageDraw, ImageFont

    t = brand["theme"]
    img = Image.new("RGB", (1200, 630), t["bg"])
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 1200, 18], fill=t["accent"])
    d.rectangle([72, 96, 88, 430], fill=t["accent"])
    name_font = ImageFont.truetype(FONT_BOLD, 92)
    tag_font = ImageFont.truetype(FONT, 40)
    small_font = ImageFont.truetype(FONT_BOLD, 30)
    d.text((128, 120), brand["name"], font=name_font, fill=t["text"])
    y = 250
    for line in textwrap.wrap(brand["tagline"], width=42):
        d.text((128, y), line, font=tag_font, fill=t["muted"])
        y += 54
    d.text((128, 520), "Public archived posts only. Found ≠ guilty.",
           font=small_font, fill=t["accent"])
    img.save(out, "PNG", optimize=True)


def og_svg(brand: dict) -> str:
    """1200x630 text SVG twin of og_png() — same layout, no binaries."""
    t = brand["theme"]
    lines = textwrap.wrap(brand["tagline"], width=42)
    tagline = "".join(
        f'<text x="128" y="{250 + i * 54}" font-family="Arial,sans-serif" '
        f'font-size="40" fill="{t["muted"]}">{escape(line)}</text>'
        for i, line in enumerate(lines))
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" '
        f'viewBox="0 0 1200 630" role="img" aria-label="{escape(brand["name"])}">'
        f'<rect width="1200" height="630" fill="{t["bg"]}"/>'
        f'<rect width="1200" height="18" fill="{t["accent"]}"/>'
        f'<rect x="72" y="96" width="16" height="334" fill="{t["accent"]}"/>'
        f'<text x="128" y="200" font-family="Arial,sans-serif" '
        f'font-size="92" font-weight="700" fill="{t["text"]}">'
        f'{escape(brand["name"])}</text>'
        f'{tagline}'
        f'<text x="128" y="550" font-family="Arial,sans-serif" '
        f'font-size="30" font-weight="700" fill="{t["accent"]}">'
        'Public archived posts only. Found ≠ guilty.</text></svg>\n'
    )


def main() -> int:
    brands = json.loads((WEB / "brands.json").read_text())["brands"]
    og_svg_only = "--og-svg-only" in sys.argv[1:]
    for key, brand in sorted(brands.items()):
        (WEB / f"og-{key}.svg").write_text(og_svg(brand))
        if og_svg_only:
            print(f"{key}: og-{key}.svg")
            continue
        (WEB / f"favicon-{key}.svg").write_text(favicon_svg(brand))
        og_png(brand, WEB / f"og-{key}.png")
        print(f"{key}: favicon-{key}.svg og-{key}.png og-{key}.svg")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
