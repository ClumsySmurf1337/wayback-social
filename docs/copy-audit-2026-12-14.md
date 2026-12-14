# Copy audit — 2026-12-14 (all pages/hosts)

John: plain copy, no jargon/sources/CLI, consistent brand/plan names, clear CTAs.

## Fixed in this batch (quick wins)
- Dashboard: stale "Local-first / history stays on your device" footer + sub + meta removed; footer now brand-correct on every host/page with "Operated by Northforge Labs LLC · Terms · Privacy".
- "tier" → "plan", "caps" → "limits" in user-facing copy (badges, pricing, research, sample, dashboard). Internal code names unchanged.
- Apex footer "Research / OSINT tool" → plain brand line (brands.json + sync + D1 seed).
- Homepage: unverifiable "Billions of archived captures" → plain claim; "nothing uploaded" (inaccurate — queries go through our server) removed.
- Header "Sign in" while signed in → "My account" (live via Clerk + last-known hint on non-Clerk pages); no transient "Not signed in" flash.
- New Terms + Privacy pages, footer-linked everywhere, in sitemap.

## Improvement areas filed as GitHub issues
1. Results table "Source" column always says "ArchiveCheck" — remove or merge into snapshot cell (folds into result-cards #71).
2. Pricing page is dense: trial strip + compare table + finite-pack paragraph repeat the same limits three ways — one plain summary, details below fold.
3. Research tools copy assumes knowledge ("deleted diff", "citations", YYYYMMDD dates) — plain labels + date picker parity with homepage.
4. Dashboard: "Log a pack I built elsewhere" + Analytics card are internal-feeling; simplify or move below fold.
5. Guides: dated 27 Nov, some predate account-first pricing — refresh dates/copy, consistent CTA to free search.
6. Sample report page is long/repetitive ("not a live result" x4) — keep honesty, cut repetition.
7. Brand taglines/CTAs differ per host but pricing/dashboard copy is apex-voiced on sub-brands — per-brand sub/CTA lines.
8. Empty/zero states + error copy sweep (search no-results, locked rows, failed networks) in plain words with next step.
