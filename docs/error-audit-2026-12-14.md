# Error audit 2026-12-14 (local)

- Python unit: 226 passed. JS: 26 web + 23 functions test files, all pass.
- Broken internal links: 0 across 18 HTML pages.
- SEO check local static serve: 23/23 (homepage + guides). Live prod check from VM: HTTP 0 (VM egress blocked, known) — needs browser/live run by parent.
- API error handling: all request.json() parses guarded (400 invalid JSON); 74 catch sites. config.js safe (no DB).
- Fixed: packs-list.js had no try/catch — D1 failure would 500 HTML; now 503 JSON + missing-DB guard. Test pass.
- Fixed: seo_check.py --help crashed (treated as URL); now usage + URL validation.
- No TODO/FIXME in web/functions JS.
- Not pushed.
