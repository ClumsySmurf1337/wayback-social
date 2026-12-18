# ArchiveCheck shared-site redesign goal

## Outcome

Deliver a complete, responsive, runnable mockup for the one shared ArchiveCheck site, then carry the approved implementation through the requested release workflow. Design ArchiveCheck first. The same code, components, CSS and layouts serve all brand hosts; the existing brand configuration supplies each host's name, copy, colors, icons and theme automatically from URL/subdomain. Do not create separate sites.

## Order of work

1. Review issue #138's desktop/mobile screenshots, the repository and the prior redesign pack. View all page types and represented states; inspect the live signed-in site without modifying account data. Keep the live browser session available.
2. Inventory Search, Pricing, signed-out Dashboard, Sample Report, Research Tools, Guides and all guide articles, Trust & Safety, Terms, Privacy, 404, sign-in, and search states. Record missing or uncaptured states and clearly label proposed designs. Include the mocked signed-in captures and their limitations.
3. Create page-by-page UI design references in `proposed-redesign/images/` using the user's approved homepage inspiration and ImageGen. Keep useful, consistent references in the proposed-design folder; remove rejected or inconsistent images as the user requested and retain the findings in the written audit. Audit the designs for accuracy, hierarchy, flows, accessibility, responsive behavior and fidelity before using them to guide implementation.
4. Implement real, selectable HTML text and interactive controls in the existing shared site. The homepage provides a simple real free-tier search with repository-configured limits; the signed-in Dashboard is the full real search workspace, with capabilities gated by the user’s actual plan. Preserve the query and state appropriately between entry and workspace and never substitute sample results. Preserve all actual Terms and Privacy content and links. Read prices, billing periods and limits from repository pricing configuration. Do not invent legal language, features, prices, claims, successful results or user data. Label samples and proposed states clearly. Any policy recommendations must be separately labeled proposals, not legal text silently inserted into the site.
5. Run the site locally; compare each desktop and mobile page and state against its design, capture inventory, live behavior and source. Verify host-driven brands, keyboard/focus, navigation, responsive reflow, contrast, legal parity, pricing and relevant tests. Record issues and unresolved gaps honestly. Keep a source-to-page coverage checklist and page previews.
6. Deliver an updated ZIP containing the runnable mockup, generated references, coverage checklist and unresolved gaps, with page previews. Follow the requested workflow: local branch from develop → PR to develop → verify Cloudflare preview → wait for the user's go → PR to main → verify production. Use Cloudflare and Clerk capabilities where needed; do not disrupt the signed-in session or modify live data unnecessarily.

## Requested workflows

Use Build Web Apps, design, web-design-guidelines, ui-ux-pro-max, design-audit, design-system, bencium-innovative-ux-designer, antigravity-skill-orchestrator, bencium-controlled-ux-designer, Superpowers and find-skills as applicable. Existing visual-QA and accessibility skills cover this task; additional installation is only needed if a real gap appears. The user has liked the homepage, compact pricing, legal, research and sample directions, but generated content must be vetted and corrected.

## Current state

Worktree: `/Users/johnhamilton/.codex/worktrees/archivecheck-redesign/wayback-social`, branch `codex/archivecheck-redesign`, based on `origin/develop`. Page and state inventory, prior audit, design system, generated concepts and content/UX caveats are in this directory. A preliminary local implementation exists; it is not complete or approved as a finished site. Live site remains signed in. Nothing has been pushed or deployed. The goal remains active.

Dashboard correction: the user rejected the oversized mobile dashboard image. Compare actual visual examples from design galleries and research applications against the live dashboard, then redesign desktop and mobile dashboard and full-search flows before further implementation. Remove rejected or visually inconsistent generated drafts from the proposed-design gallery as the user requested; retain concise written audit findings. Reuse existing browser tabs where possible and keep the live sign-in session available.

Latest navigation and workflow direction: redesign the dashboard as the working area for actual search and research workflows, not merely account cards. Move account, plan, billing and sign-out access to a top-right account control; remove the existing bottom toolbar and keep accessible navigation at all widths. Reorganize existing content as needed while retaining actual functionality and plan gates. Audit complete user flows and pages with UI/UX Pro Max and against the live site, responsive behavior and current design patterns.
