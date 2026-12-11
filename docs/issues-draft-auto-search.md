# Auto-search all archives — issue drafts (2026-11-27)

John, 2026-11-27 17:12 EST: users should NOT select an archive source.
A search runs across ALL sources automatically and merges the results.
File as three GitHub issues (titles below; GitHub assigns numbers at
creation — #34 is drafted-not-filed, so these land after it). Do NOT
file without John's say-so on the approval card (same as #34).

## Issue A — Auto-search all archives by default (merged results)

**Problem.** The search console has an "Archive source" dropdown
(Wayback Machine CDX / Arquivo.pt / Ghostarchive / Common Crawl /
All archives) and defaults to Wayback only. A visitor has to know
which archive holds a post — they don't, and they shouldn't have to.
The "All archives" mode (`both`) already exists in code
(`web/console.js` run flags, `web/index.html` option value `both`)
but it is not the default and most visitors never find it.

**Change.** Every main-console search runs all four archive sources
in parallel — Wayback CDX, Arquivo.pt, Ghostarchive, Common Crawl
(MemGator feeds the Ghostarchive/Memento path where it applies) —
and merges the results into one list.

**How the merge works (decided, write it down):**
- Run all four in parallel, each with its own timeout. A source
  that times out or errors does NOT fail the search: return what
  arrived and say so honestly on the page, e.g. "Ghostarchive timed
  out — results from 3 of 4 archives". (CDX is slow/flaky; Arquivo
  has a ≥1yr embargo; Common Crawl is async — partial results are
  the normal case, not an error.)
- Deduplicate by canonical URL + timestamp; sort newest-first
  (current order). Every row keeps its source label, and the results
  header keeps per-source counts (already rendered).
- **Tier caps apply to the MERGED result set, per search — not per
  source.** Free 25 / Starter 250 / Pro 2,500 / Studio 25,000
  captures per search is the merged, deduplicated list truncated to
  the tier cap. Per-source caps would quadruple the effective cap
  and break the pricing promise ("25 captures per search") and the
  text-fetch ledger (5 / 100 / 1,000 / 10,000 replay fetches per
  search — also per merged set). The cap text on the page stays
  exactly as it is; only the source of the rows changes.
- Keyword (Arquivo.pt full-text, Pro-gated) stays Pro-only: when a
  keyword is entered, Arquivo runs in keyword mode and the other
  sources run normally. Keyword + URL mode together stays disallowed
  (current rule).
- Single-post-URL mode is unchanged (one post, cap applies).
- Demo search stays Wayback-only (jack's first post, 2006) — it is
  a fixed demo, not a search.

**Advanced override (kept, with a reason).** The main console gets
no picker at all. A per-source filter survives in exactly one place
— the Research tools page (Issue C) — because evidence packs cite
the archive of origin, and an investigator must be able to verify
which archive holds a capture. The CLI keeps its `--source` flag
(internal only, never on the public site).

**Acceptance.** Free search returns merged rows from 2+ sources
inside the 25 cap; a timed-out source is noted on the page and the
search still completes; per-source labels + counts still render;
unit + E2E tests updated (the strict E2E source test must cover the
merged path); live check on the preview with a real handle.

## Issue B — Remove the Archive source picker from the main search console

**Problem.** Same as Issue A, UI side: `#source` in `web/index.html`
(and its `#source-note` + the keyword enable/disable coupling in
`web/arquivo.js` `syncSourceUI`) makes the console look like a
developer tool and hides the best mode behind a dropdown.

**Change.**
- Remove the `#source` select and `#source-note` from `web/index.html`.
- The main search path hardcodes all-sources (Issue A); remove the
  `($("source").value || "wayback")` read in `web/console.js` and
  the "Default: Wayback CDX" comment.
- Keyword field: no longer disabled by source — it is enabled for
  Pro (Arquivo always runs now) and disabled with the Pro-gate note
  for lower tiers (current gate text stays).
- This feeds the layout redesign (John, 2026-11-27 17:11 EST): the
  redesigned search console has no picker row at all.

**Depends on:** Issue A (land together or A first).
**Acceptance.** No `#source` element on the homepage; a search from
the console returns merged results; no console error; E2E console
tests updated; live check on the preview.

## Issue C — Per-source filter on the Research tools page (advanced override)

**Problem.** Evidence packs and citations must name the archive a
capture came from. A merged-only view cannot prove which archive
holds a capture — an investigator, journalist, or legal user needs
to filter to one archive to verify provenance.

**Change.** Add a source filter to the Research tools page only
(batch / deleted diff / citations): All archives (default) or one
of Wayback CDX / Arquivo.pt / Ghostarchive / Common Crawl. It
reuses the existing per-source run flags and per-row source labels.
The main console stays picker-free (Issue B); this is the one
deliberate exception, and the page says why in one line
("Filter by archive to verify where a capture came from — evidence
packs cite the archive of origin.").

**Acceptance.** Filter changes which sources run on the Research
tools page only; evidence-pack citations still name the source per
capture; main console unaffected; tests + live check.
