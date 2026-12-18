# ArchiveCheck redesign — work-in-progress review pack

This is a review build of the shared site, not a production release. It includes the current source, responsive page previews, visual references, source coverage and open verification gaps. Images labeled simulated use test data; they are not live searches or user accounts.

## Run locally

From the extracted folder, using Node.js 22 or newer:

```sh
node scripts/dev-server.mjs 8902
```

Open `http://localhost:8902/?cdx=proxy` for the website. Open `redesign/proposed-redesign/index.html` as a local file to review the references and screenshots. The staging-only brand selector at the bottom of the page previews the configured themes; deployed sites select their brand from the hostname.

The local server can serve the website and archive proxy routes, but it does not supply production account, database, storage, billing or bot-check bindings. Where those are absent the site may report that the relevant service is unavailable. Search results, if requested, depend on the real upstream archives; the screenshots marked simulated use test responses instead.

## Review documents

- `REDESIGN-INVENTORY.md` — page and state inventory.
- `redesign/source-to-page-checklist.csv` — source-to-page coverage and open checks.
- `redesign/proposed-redesign/index.html` — screenshots and proposed visual references.
- `redesign/proposed-redesign/DESIGN-AUDIT.md` and `USER-FLOWS.md` — design findings and flow coverage.
- `redesign/source/capture-coverage.csv` — issue screenshot coverage.

## Remaining work

A draft PR against develop and a Cloudflare branch preview are available. A real Free search on the preview completed and showed ten rows plus an incomplete-index warning. One returned URL had a non-post-looking identifier, so the results wording now says unique URLs rather than asserting that each index entry is a verified post. Archive URL classification still needs investigation; an indexed URL alone does not establish its content. Real signed-in search, Clerk return, billing and research workflows still need testing in the deployed preview. The per-page visual and accessibility audit is not complete; screenshots and reflow checks are not a substitute for a full audit. Production changes require the user's go after the develop preview is verified.

The existing Terms and Privacy document text and links are retained from the repository. Pricing and plan data are sourced from the repository configuration. Proposed visual references may contain inaccurate generated copy and must not be treated as product or legal facts.
