#!/usr/bin/env python3
"""Weekly SEO report: run the seo_check checks and write a dated
markdown report (stdlib only; network only via seo_check.fetch).

Usage:
  python3 scripts/seo_weekly_report.py
  python3 scripts/seo_weekly_report.py --base http://localhost:8000/
  python3 scripts/seo_weekly_report.py --out docs/seo-report-2026-12-12.md
  python3 scripts/seo_weekly_report.py --stdout

Defaults: --base https://deletedproof.northforgelabs.dev and
--out docs/seo-report-YYYY-MM-DD.md (today, under the repo root).
--stdout prints the report instead of writing a file (combine with
an explicit --out to do both). Exit code mirrors seo_check.py:
0 when every check passes, 1 when any check fails — the report is
written either way. See docs/seo-monitor.md for the weekly routine.
"""
from __future__ import annotations

import argparse
import sys
from datetime import date
from pathlib import Path
from xml.etree import ElementTree

# seo_check.py lives beside this script; make the import work both
# when run as `python3 scripts/seo_weekly_report.py` and when this
# module is loaded by path from the tests.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from seo_check import check, check_pages, fetch  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_BASE = "https://deletedproof.northforgelabs.dev"
STALE_DAYS = 14

MANUAL_CHECKLIST = (
    "Google Search Console → Performance: which queries brought "
    "clicks? Any new query in the top 20 gets a guide or a homepage "
    "tweak. Check Coverage for errors.",
    "Bing Webmaster Tools → same, quick glance (Bing feeds DuckDuckGo).",
    "Cloudflare Web Analytics → top pages, top referrers, any 404 "
    "spike (a 404 spike usually means a preset anchor link broke).",
)


def parse_sitemap(xml: str | bytes) -> list[dict]:
    """Parse sitemap XML into [{"loc": str, "lastmod": str | None}].

    Pure and offline. Namespace-agnostic (matches on local tag
    names); entries without a <loc> are skipped, a missing <lastmod>
    becomes None, and empty/malformed XML yields [].
    """
    if not xml:
        return []
    try:
        root = ElementTree.fromstring(xml)
    except ElementTree.ParseError:
        return []
    entries: list[dict] = []
    for url in root.iter():
        if url.tag.rsplit("}", 1)[-1] != "url":
            continue
        loc = lastmod = None
        for child in url:
            tag = child.tag.rsplit("}", 1)[-1]
            text = (child.text or "").strip()
            if tag == "loc":
                loc = text or None
            elif tag == "lastmod":
                lastmod = text or None
        if loc:
            entries.append({"loc": loc, "lastmod": lastmod})
    return entries


def discover_guide_pages(guides_dir: Path | None = None) -> list[str]:
    """Guide page paths from web/guides/*/index.html, sorted.

    Returns site paths like "guides/find-deleted-tweets/" ready for
    seo_check.check_pages. The guides index itself
    (web/guides/index.html) is not matched by the */index.html glob.
    """
    guides_dir = guides_dir if guides_dir is not None else ROOT / "web" / "guides"
    return sorted(
        f"guides/{p.parent.name}/"
        for p in guides_dir.glob("*/index.html")
        if p.is_file()
    )


def _parse_lastmod(value: str | None) -> date | None:
    """First 10 chars of a lastmod (date or datetime) as a date."""
    if not value:
        return None
    try:
        return date.fromisoformat(value.strip()[:10])
    except ValueError:
        return None


def _cell(text: str) -> str:
    """Escape a value for a markdown table cell."""
    return str(text).replace("|", "\\|").replace("\n", " ")


def render_report(report_date: date, base: str,
                  results: list[tuple[str, bool, str]],
                  sitemap_entries: list[dict],
                  guide_pages: list[str]) -> str:
    """Render the weekly report markdown. Pure and offline: the
    stale-sitemap warning compares the newest lastmod against
    report_date, so tests pass a fixed date."""
    passed = sum(1 for _, ok, _ in results if ok)
    failed = len(results) - passed

    lines = [
        f"# Weekly SEO report — {report_date.isoformat()}",
        "",
        f"- Date: {report_date.isoformat()}",
        f"- Base: {base}",
        f"- Checks: {passed}/{len(results)} passed, {failed} failed",
        "",
        "## Checks",
        "",
        "| Check | Result | Detail |",
        "| --- | --- | --- |",
    ]
    for name, ok, detail in results:
        lines.append(f"| {_cell(name)} | {'PASS' if ok else 'FAIL'} "
                     f"| {_cell(detail)} |")
    if not results:
        lines.append("| (no checks run) | FAIL | |")

    lastmods = [d for d in (_parse_lastmod(e.get("lastmod"))
                            for e in sitemap_entries) if d]
    lines += ["", "## Sitemap", "",
              f"- URL count: {len(sitemap_entries)}"]
    if lastmods:
        newest, oldest = max(lastmods), min(lastmods)
        lines.append(f"- Newest lastmod: {newest.isoformat()}")
        lines.append(f"- Oldest lastmod: {oldest.isoformat()}")
        age = (report_date - newest).days
        if age > STALE_DAYS:
            lines.append(
                f"- ⚠️ Stale sitemap: newest lastmod is {age} days old "
                f"(> {STALE_DAYS} days) — check it matches the last "
                "deploy date.")
        else:
            lines.append(f"- Lastmod freshness: OK (newest {age} days old).")
    else:
        lines.append("- Newest lastmod: n/a")
        lines.append("- Oldest lastmod: n/a")
        lines.append("- ⚠️ Stale sitemap: no lastmod dates found — "
                     "check the sitemap matches the last deploy date.")

    lines += ["", "## Guide pages checked", ""]
    if guide_pages:
        lines += [f"- `{page}`" for page in guide_pages]
    else:
        lines.append("- None found under `web/guides/*/index.html`.")

    lines += ["", "## Manual checklist", ""]
    lines += [f"- [ ] {item}" for item in MANUAL_CHECKLIST]
    lines.append("")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Run the SEO checks and write the weekly report.")
    parser.add_argument("--base", default=DEFAULT_BASE,
                        help=f"site base URL (default {DEFAULT_BASE})")
    parser.add_argument("--out", default=None,
                        help="report path (default "
                             "docs/seo-report-YYYY-MM-DD.md under the "
                             "repo root)")
    parser.add_argument("--stdout", action="store_true",
                        help="print the report to stdout instead of "
                             "writing a file (with an explicit --out, "
                             "do both)")
    args = parser.parse_args(argv)

    today = date.today()
    base = args.base.rstrip("/")
    guide_pages = discover_guide_pages()
    results = check(base)
    if guide_pages:
        results += check_pages(base, guide_pages)
    status, sitemap_xml = fetch(base + "/sitemap.xml")
    entries = parse_sitemap(sitemap_xml) if status == 200 else []
    report = render_report(today, base, results, entries, guide_pages)

    if args.stdout:
        print(report)
    if not args.stdout or args.out:
        out = (Path(args.out) if args.out
               else ROOT / "docs" / f"seo-report-{today.isoformat()}.md")
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(report, encoding="utf-8")
        print(f"Wrote {out}", file=sys.stderr)
    failed = sum(1 for _, ok, _ in results if not ok)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
