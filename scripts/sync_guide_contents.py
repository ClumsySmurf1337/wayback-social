#!/usr/bin/env python3
"""Sync guide contents navigation from each article's existing headings."""
import argparse
import html
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARTICLES = sorted((ROOT / 'web/guides').glob('*/index.html'))
BEGIN, END = '  <!-- GUIDE-CONTENTS:START -->', '  <!-- GUIDE-CONTENTS:END -->'
HEADING = re.compile(r'<h2(?: id="guide-section-\d+")?>([^<]+)</h2>')


def render(source):
    source = source.replace('<body class="narrow">', '<body class="narrow guide-article">')
    if 'class="guide-back"' not in source:
        source = source.replace('<header>\n  <h1>', '<header>\n  <a class="guide-back" href="../">← All guides</a>\n  <h1>', 1)
    source = re.sub(r'\n' + re.escape(BEGIN) + r'.*?' + re.escape(END) + r'\n', '\n', source, flags=re.S)
    start, tail = source.split('<main id="main">', 1)
    main, after = tail.split('</main>', 1)
    headings = []
    def assign(match):
        headings.append(html.unescape(match.group(1)))
        return f'<h2 id="guide-section-{len(headings)}">{match.group(1)}</h2>'
    main = HEADING.sub(assign, main)
    if not headings:
        raise ValueError('No article headings found')
    links = ''.join(f'<li><a href="#guide-section-{i}">{html.escape(title)}</a></li>' for i, title in enumerate(headings, 1))
    contents = f'\n{BEGIN}\n  <details class="guide-contents" style="--guide-sections: {len(headings)}"><summary>On this page</summary><nav aria-label="Article contents"><ol>{links}</ol></nav></details>\n{END}'
    return start + '<main id="main">' + contents + main + '</main>' + after


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    stale = []
    for path in ARTICLES:
        original = path.read_text()
        updated = render(original)
        if updated != original:
            stale.append(str(path.relative_to(ROOT)))
            if not args.check:
                path.write_text(updated)
    if args.check and stale:
        parser.exit(1, 'Out of date: ' + ', '.join(stale) + '\n')


if __name__ == '__main__':
    main()
