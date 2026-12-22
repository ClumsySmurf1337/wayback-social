#!/usr/bin/env node
/* #157 benchmark matrix: languages x site x phrase x dates.
 * Default: dry-run prints matrix (no network, no cost).
 * --live: bounded probes (maxItems=2, sequential, polite) against
 * the full-text upstream directly; states are answered /
 * answered_empty / didnt_answer — never collapsed. Tier/host proof
 * is separate: keyword is Pro-gated, so signed-out preview/prod
 * checks verify gate + UI, not results. */
import { parseKeywordQuery } from "../functions/_lib/keyword-query.js";
const MATRIX = [
  { q: "Lisboa language:pt site:*.wikipedia.org" },
  { q: '"Madrid" language:es' },
  { q: "Paris language:fr -spam" },
  { q: "Berlin language:de type:html" },
  { q: "Москва language:ru" },
  { q: "twttr site:x.com" },
];
const live = process.argv.includes("--live");
for (const row of MATRIX) {
  const p = parseKeywordQuery(row.q);
  if (p.error) { console.log(row.q, "PARSE_ERROR", p.error); continue; }
  if (!live) { console.log(row.q, "->", JSON.stringify(p)); continue; }
  const u = new URL("https://arquivo.pt/textsearch");
  u.searchParams.set("q", p.q); u.searchParams.set("maxItems", "2");
  if (p.language) u.searchParams.set("language", p.language);
  if (p.sites.length) u.searchParams.set("siteSearch", p.sites.join(","));
  if (p.type) u.searchParams.set("type", p.type);
  const t0 = Date.now();
  try {
    const res = await fetch(u, { signal: AbortSignal.timeout(30000),
      headers: { "User-Agent": "wayback-social-benchmark/1.0" } });
    if (!res.ok) { console.log(row.q, "didnt_answer HTTP", res.status, Date.now() - t0 + "ms"); continue; }
    const data = await res.json();
    const n = Array.isArray(data.response_items) ? data.response_items.length : -1;
    console.log(row.q, n > 0 ? "answered" : n === 0 ? "answered_empty" : "didnt_answer",
      "items=" + n, Date.now() - t0 + "ms");
  } catch (e) { console.log(row.q, "didnt_answer", e.name, Date.now() - t0 + "ms"); }
}
