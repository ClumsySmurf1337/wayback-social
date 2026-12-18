#!/usr/bin/env python3
"""Synchronize checked-in search-panel markup from its single source."""
import argparse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
START = "  <!-- SEARCH-PANEL:START -->"
END = "  <!-- SEARCH-PANEL:END -->"
SOURCE = ROOT / "scripts/templates/search-panel.html"
PAGES = (ROOT / "web/index.html", ROOT / "web/dashboard.html")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    source = SOURCE.read_text().rstrip("\n")
    stale = []
    for path in PAGES:
        original = path.read_text()
        before, rest = original.split(START, 1)
        _, after = rest.split(END, 1)
        updated = before + START + "\n" + source + "\n" + END + after
        if updated != original:
            stale.append(str(path.relative_to(ROOT)))
            if not args.check:
                path.write_text(updated)
    if stale and args.check:
        parser.exit(1, "Out of date: " + ", ".join(stale) + "\n")


if __name__ == "__main__":
    main()
