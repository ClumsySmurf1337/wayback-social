# ArchiveCheck redesign — work-in-progress review pack

This is a review build of the shared site, not a production release. It includes the current source, responsive page previews, visual references, source coverage and open verification gaps. Images labeled simulated use test data; they are not live searches or user accounts.

## Run locally

From the extracted folder, using Node.js 22 or newer:

```sh
node scripts/dev-server.mjs 8902
```

Open `http://localhost:8902/?cdx=proxy` for the website. Open `redesign/proposed-redesign/index.html` as a local file to review the references and screenshots. For local or staging brand checks, append `&brand=legal` (or use `?brand=legal` when no query exists); deployed sites select their brand from the hostname.

The local server can serve the website and archive proxy routes, but it does not supply production account, database, storage, billing or bot-check bindings. Where those are absent the site may report that the relevant service is unavailable. Search results, if requested, depend on the real upstream archives; the screenshots marked simulated use test responses instead.

## Review documents

- `REDESIGN-INVENTORY.md` — page and state inventory.
- `redesign/source-to-page-checklist.csv` — source-to-page coverage and open checks.
- `redesign/PAGE-VISIBILITY-AND-SEO-AUDIT.md` — public versus authenticated page visibility, conversion hierarchy and metadata findings.
- `redesign/proposed-redesign/index.html` — screenshots and proposed visual references, including a contact sheet of all ten guide article openings.
- `redesign/proposed-redesign/DESIGN-AUDIT.md`, `MOBILE-REFERENCE-AUDIT.md` and `USER-FLOWS.md` — design findings, reference comparison and flow coverage.
- `redesign/source/capture-coverage.csv` — issue screenshot coverage.
- `redesign/COPY-AUDIT-BACKLOG.md` — later copy and claim review, separate from the current UI refinement.

## Remaining work

The signed-out Dashboard is not a page: visitors use the public homepage and real sign-in entry; a signed-in account lands on the Dashboard. The homepage shows one Free-limited search. Full search and account/research workflows remain in the authenticated Dashboard. See the page visibility audit and ordered review list.


Earlier preview search observations and remaining real-service checks are documented in `PAGE-VISIBILITY-AND-SEO-AUDIT.md`. This local revision has not been deployed or pushed. The latest responsive browser sweep passed 575 checks: 560 page/flow and 15 SSR branding cases across 320/390/768/1280px and five brand themes. The sweep found and fixed a narrow 320px Dashboard overflow. It uses simulated authentication and does not validate live API results. The review gallery links 59 page/state preview images in `redesign/proposed-redesign/images/`. SSR branding passed 15/15, UI-token/brand-sync checks 17/17, Node branding/tier/search checks 27/27, and served homepage/pricing SEO checks 23/23. Pricing UI assertions passed 59/59. This remains a proposal build; no Cloudflare or GitHub changes were made.

Open before acceptance: verify real Clerk return/cancel/error states, signed-in search and research workflows, billing and plan gates on the develop preview; investigate archive URL classification; visually sweep all configured brand hosts; review 320px/768px, real 200% zoom, keyboard and assistive technology; and verify deployed unknown-path routing. Free-mode enforcement for paid signed-in accounts is verified by server tests (26/26) and one simulated browser search flow (1/1). Do not deploy to production until the user reviews the develop preview and gives the go-ahead.

The existing Terms and Privacy document text and links are retained from the repository. Pricing and plan data are sourced from the repository configuration. Proposed visual references may contain inaccurate generated copy and must not be treated as product or legal facts.

The review gallery is available as [index.html](proposed-redesign/index.html). Its screenshots are local files; the active localhost app server serves the `web/` app root and does not serve this gallery route. No production deploy was made.

The 21 December 19:33 local refresh consolidates the route-active header state, uses the same understated navigation styling across pages, removes injected sidebar icons/labels from the public header, keeps Log in / Upgrade in the compact header, and updates Home to a single Free-limited search. The local review ZIP at the repository root should be regenerated after each approved capture refresh; all current preview PNGs are in `redesign/proposed-redesign/images/`.

The final header review for this ZIP passed 11 route/keyboard-menu checks, 36 desktop/mobile page captures (excluding a Research local-auth wait), 20 homepage viewport/theme checks at 320px, and 26 homepage/brand-registry checks. Full all-route width, auth, API, and develop-preview checks remain separate gates listed above.
