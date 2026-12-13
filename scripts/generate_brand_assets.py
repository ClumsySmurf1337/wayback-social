"""Generate per-brand favicon SVGs + 1200x630 OG PNGs from brands.json.

Run: python3 scripts/generate_brand_assets.py
Outputs web/favicon-<key>.svg and web/og-<key>.png for all five brands.
OG PNGs are binary: they must be included in a push that supports
binaries (the UTF-8 push-files route cannot carry them).
"""
from __future__ import annotations

import json
import textwrap
from pathlib import Path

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


def main() -> int:
    brands = json.loads((WEB / "brands.json").read_text())["brands"]
    for key, brand in sorted(brands.items()):
        (WEB / f"favicon-{key}.svg").write_text(favicon_svg(brand))
        og_png(brand, WEB / f"og-{key}.png")
        print(f"{key}: favicon-{key}.svg og-{key}.png")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
