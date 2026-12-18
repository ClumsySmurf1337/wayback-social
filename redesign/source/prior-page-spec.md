# Page redesign specification

## Shared shell

Keep the five product names, palettes, and audience-specific messages from `web/brands.json`. Use a consistent navigation model: brand mark, Search, Pricing, Guides, Trust & safety, and an account action. On mobile, use one menu button with an accessible expanded state. In the app shell, adapt emphasis for the signed-in workspace; in signed-out views, make the account action explicit.

Use a readable main column (about 68–76 characters for prose), consistent spacing, and one primary CTA per section. Keep the ethical guardrail near search/results and on Trust: public archived posts only; found does not establish guilt; not found does not prove a person never posted.

## Home / Search

**Observed:** Handle / Post URL / Keyword tabs and the search task are visible. Plan badges, a three-step explainer, pricing/account accordions, and repeated footer links compete with the form. On mobile the fields stack vertically and the primary action is far down the page.

**Desktop:** A short host-specific heading and sentence, then two columns: search card (~2/3) and compact “What you’ll get” sample card (~1/3). Keep search-type tabs and the single main input. Put network and dates into a short row; move date range, result limit, and advanced filters behind a labeled disclosure. Show real free limits next to “Search archive”; make “Open sample report” secondary.

**Mobile:** Show search type and its input first. Put advanced settings in a disclosure and keep the primary action full-width. Place sample/trust content below the form. Do not add a sticky action until keyboard and viewport-resize behavior are checked.

**States:** Empty, invalid handle/URL, running, partial response, completed, zero results, stopped, and retry. Never invent a percent complete. Name networks that did not answer and preserve partial results.

## Pricing

**Observed:** Five offer cards, payment-mode switch, a bundle orphaned onto a second desktop row, long “Try before you buy” copy, wide feature matrix, and top-up card. Mobile stacks the full page and makes the comparison hard to scan. Screenshot trial offers conflict with `pricing.yaml`.

**Desktop:** Start with “Choose how to pay” and a clear cadence switch. Display Free, Starter, Pro Pack, and Studio together; place All-in Bundle in its own full-width block. Each card has price/cadence, audience, 3–5 differentiating limits, and one CTA. Show launch end conditions near the price only when current. Follow with one exhaustive comparison and then the text-fetch top-up. State that Free is the no-charge way to try the product.

**Mobile:** One plan per row with matching structure. Make “Compare all limits” a disclosure with a labeled stacked comparison or a visibly scrollable matrix. Do not silently clip columns.

**Source rule:** The screenshot shows old copy. Pull prices, cadence, limits, and featured flags from `pricing.yaml` using the repo’s sync path. Do not show screenshot-only trials/passes unless the source is changed.

## Dashboard (signed out)

All six host pairs show “Checking your sign-in…” skeletons. The signed-in state and real sign-in flow were not captured. Show a real signed-out card and back-to-search link. If Clerk is loading, show a brief skeleton then an accessible timeout/error with Retry and a return path. Never leave the skeleton indefinitely. Inspect the live Clerk modal, focus behavior, validation, and return-path handling before final QA.

## Sample report

**Observed:** Strong transparency, summary, timeline, 14-network coverage, status definitions, evidence-pack contents, ethics, and live-result disclaimer. The page is long and repeats the sample-not-live caveat. The screenshot shows one sample row and explicitly says it is not from a live search.

Lead with a compact sample banner and summary: handle, date range, captures shown, live-check status. Follow with timeline and a representative result. Move methodology, network coverage, definitions, and evidence-pack details lower or into sections. Keep “sample, not a live search” visible at the top and retain the caveat at the end. Never imply a deleted verdict for an unverified row.

## Terms and Privacy

Keep the complete text. Add contents anchors on desktop and a compact “On this page” selector on mobile. Use one reading column, clear section numbering, last-updated date, and contact links. In Privacy, make “what we collect / use / retain / do not collect” easy to scan at the top. Do not hide material disclosures behind accordions.

## Research tools

All six host pairs show only a title, description, and skeleton card; the signed-out tool cannot be evaluated. Decide whether the tool is public or account-gated, then make the state explicit. If public, render the batch/date form and sample result. If gated, explain why, show Sign in / Create account, and retain a Search recovery path. If loading fails, offer retry. Use plain labels and the same date picker as Home.

## Trust & safety

Put three principles first: public archived material only; a dated capture does not prove authorship or intent; missing capture is not proof that a post never existed. Follow with a short “How to read a result” sequence, then methodology, fair-use limits, prohibited uses, and corrections/contact. PastProof can add legal context without claiming court-ready evidence.

## Guides

Use the right host brand and voice in the title. Group guides by task (find a post, understand a result, build a report, use a network); shorten descriptions and provide one consistent next step to free search. The screenshots show ArchiveCheck guide headings even on sub-brand hosts.

## 404

The message and links are present but visually quiet. Keep the plain explanation, promote “Back to Search,” and keep Guides/Pricing secondary. Preserve the correct brand and theme.

## Search results (apex extra)

The issue labels this capture bot-check incomplete. It is not evidence of actual results or successful recovery. State that the search could not finish, identify any real partial output, and offer Retry, a single-network search, or sample report. Do not invent totals or fake progress.

## Sign-in modal (apex extra)

The issue labels this a fallback, not the actual modal. The dialog and its interactions cannot be reviewed from this image. Before handoff, inspect the live dialog for accessible title, focus containment/return, close action, provider errors, and return path.
