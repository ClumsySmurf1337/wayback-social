# User-flow design and validation matrix

These are design and QA targets. They do not assert that a live search, checkout, sign-in or test has succeeded. Actual content and available actions follow the existing implementation.

| Flow | Entry → action → expected state | Design / verification notes |
| --- | --- | --- |
| Homepage free search | Homepage → simple handle/network search → real free-tier search → real returned results, partial, empty or failure | The user confirmed this is live, not a demo. Apply existing free-tier limits. Preserve input on failure and provide a clear route to the full signed-in dashboard workspace. Never fabricate results or conflate timeout with zero results. |
| Dashboard full search | Sign in → Dashboard search workspace → choose Handle, Post URL or Keyword and available filters → run → loading / results / partial / empty / failure | Existing plan gates and limits remain authoritative. Announce status; show Pause/Stop/Resume only when applicable. Define and verify query handoff between homepage and dashboard. |
| Search by URL | Search → Post URL tab → enter URL → submit → result or recoverable error | Use actual network detection and validation; do not invent a result. |
| Keyword | Search → Keyword tab → enter keyword/optional handle → submit or tier gate | Indicate Pro requirement using source-backed behavior. Keep upgrade path and entered input if applicable. |
| Search failure | Error or failed bot check → read actual message → retry or open clearly labeled sample | Preserve any partial data, distinguish unknown from no matches, and avoid guessed causes. Images are proposals; source behavior and live observations govern. |
| Guest sign-in | Signed-out homepage or public Research/sign-in link → actual provider dialog → sign in or cancel → return to originating context | There is no signed-out Dashboard. Confirm title, label, focus containment/return, Escape and provider error/loading states. Do not create a fake credential form in the mockup. |
| Research | Signed in → Research tools → expand → Batch, Deleted diff or Citations → enter data / run → progress → results or error → applicable exports | Retain actual gating, plan limits, pause/stop/resume and no-result states. Test with mocks, not real personal targets. |
| Pricing | Pricing → monthly / annual / one-time → inspect plan details and comparison → select available action → sign in or configured checkout | Price, cadence, limits, pass options and checkout availability follow config; use test environment; never make a purchase. Bundle and top-up remain distinct. |
| Dashboard | Successful sign-in → land on the full signed-in Dashboard; signed-out visitor → homepage/sign-in entry, never a guest Dashboard | Dashboard prioritizes real search and research workflows. Usage, history, account, billing and packs remain reachable. Test empty/populated examples with synthetic data; do not alter real account data. |
| Sample | Search → Sample report → read sample banner, timeline and definitions → Search | Explicitly identify the sample and status; preserve verified example and uncertainty. |
| Reading | Guides / Trust / Terms / Privacy → navigate sections → follow relevant links | Preserve original content and link destinations. At mobile width keep reading order, usable content navigation and full legal text. |
| Recovery | Missing route → 404 → Search or other existing recovery link | Brand and navigation reflect current host. |

## Required validation states

For every control: default, hover where applicable, focus, selected/expanded, disabled, loading and error where relevant. Test 320/390/768/1280px, large text/zoom, all configured brand palettes, keyboard-only traversal and reduced motion. Record actual browser evidence, not assumptions from a static concept. Check generated images for invented features, and check use of brand labels/metadata on actual subdomains as well as the staging URL parameter.

## Architecture implications (verify during integration)

The current full search engine is coupled to IDs on `web/index.html` (`console.js`, `modes.js`, `results-tabs.js` and related scripts). The dashboard currently links back to that homepage; `auth-ui.js` redirects signed-out visitors away from Dashboard/Research and redirects signed-in homepage visitors unless a search parameter is present. The signed-out Dashboard state is intentionally absent. The requested full Dashboard search cannot be achieved by CSS alone. Plan a shared search component/controller with one source of search logic and tier enforcement, a simple homepage entry and a full Dashboard presentation. Preserve deep links, existing Research handoff and provider return behavior. Prefer the existing same-tab session storage for transient query handoff when feasible; avoid putting new searched handles in URLs or logs. Check expired/unavailable storage and cross-host boundaries, and do not automatically re-run a user's search merely on navigation. Validate free vs paid caps server-side, not just by hiding controls.
