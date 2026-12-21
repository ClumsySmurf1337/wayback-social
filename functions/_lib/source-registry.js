/* Dynamic plugin source registry (#152/#155). A source may only be
 * enabled when it passes vetting: free, no spam/upsell, no sign-up,
 * public archived content, API/ToS allows our use, live probe on
 * record. Rejected candidates stay listed disabled with the reason
 * so they cannot silently come back. Public UI never names these. */
export const SOURCE_REGISTRY = [
  { id: "wayback", capabilities: ["exact_url","username","cdx"], free: true,
    no_signup: true, no_spam: true, public_archived: true, tos_ok: true,
    rate_limit: "polite, cached", timeout_ms: 35000, enabled: true,
    health_probe: "CDX x.com/jack 200 (2026-12-18)", scope: "URL captures" },
  { id: "fulltext", capabilities: ["keyword","site","language","type","exact_url","cdx"],
    free: true, no_signup: true, no_spam: true, public_archived: true, tos_ok: true,
    rate_limit: "250 req/60s per IP upstream", timeout_ms: 35000, enabled: true,
    health_probe: "textsearch language=pt siteSearch=*.wikipedia.org 200 (2026-12-18)",
    scope: "Full-text index, Portuguese-weighted, results at least a year old (embargo); other languages work but coverage skews" },
  { id: "ghostarchive", capabilities: ["exact_url","username"], free: true,
    no_signup: true, no_spam: true, public_archived: true, tos_ok: true,
    rate_limit: "polite exact-URL only", timeout_ms: 35000, enabled: true,
    health_probe: "exact-URL search 200 (2026-12-18)", scope: "Exact URL / X+Bluesky listing" },
  { id: "commoncrawl", capabilities: ["exact_url","username","cdx"], free: true,
    no_signup: true, no_spam: true, public_archived: true, tos_ok: true,
    rate_limit: "index API, backoff", timeout_ms: 35000, enabled: true,
    health_probe: "collinfo intermittent — didn't-answer is a state, not zero",
    scope: "Monthly broad crawl, URL-indexed" },
  { id: "warp", capabilities: ["exact_url"], free: true,
    no_signup: true, no_spam: true, public_archived: true, tos_ok: true,
    rate_limit: "polite exact-URL only", timeout_ms: 20000, enabled: true,
    health_probe: "TimeMap ndl.go.jp 222 captures 2009-2026 + clean answered-empty (2026-12-19)",
    scope: "Japanese public institutions; slow (~12-14s); ~10% premises-only may not replay" },
  { id: "uk_gov_web_archive", capabilities: ["exact_url"], free: true, no_signup: true,
    no_spam: true, public_archived: true, tos_ok: true, enabled: false,
    reason: "Didn't-answer 2026-12-19: AWS WAF human verification (405) on documented pywb TimeMap/CDX; retest if whitelisting/WAF changes — not zero" },
  { id: "australian_web_archive", capabilities: ["exact_url"], free: true, no_signup: true,
    no_spam: true, public_archived: true, tos_ok: true, enabled: false,
    reason: "Didn't-answer 2026-12-19: Anubis bot check (307); Trove API key-gated + excludes archived sites — not zero" },
  { id: "library_of_congress", capabilities: ["exact_url"], free: true, no_signup: true,
    no_spam: true, public_archived: true, tos_ok: false, enabled: false,
    reason: "Didn't-answer/rejected 2026-12-19: no documented TimeMap/CDX API, 403 probes, curated scope — not zero" },
  { id: "memgator_public", capabilities: ["exact_url"], free: true, no_signup: true,
    no_spam: true, public_archived: true, tos_ok: true, enabled: false,
    reason: "Didn't-answer 2026-12-19: TimeMap 404/timeout, upstream failures; self-host filtered pattern only, archive.today filtered out" },
  { id: "archive_today", capabilities: ["exact_url"], free: true, no_signup: true,
    no_spam: false, public_archived: true, tos_ok: false, enabled: false,
    reason: "Rejected: CAPTCHA/429, no public API, trust/reliability failures; links-only via aggregator, never integrated/scraped" },
  { id: "pagecached", capabilities: ["exact_url"], free: true, no_signup: true,
    no_spam: true, public_archived: true, tos_ok: false, enabled: false,
    reason: "Rejected as source: no API, unverified cache claims; learn source list only" },
  { id: "people_search", capabilities: ["username"], free: false, no_signup: false,
    no_spam: false, public_archived: false, tos_ok: false, enabled: false,
    reason: "Rejected: addresses/phone/voter/relatives, upsells, FCRA/ethics — never" },
  { id: "dark_web", capabilities: ["keyword"], free: true, no_signup: true,
    no_spam: false, public_archived: false, tos_ok: false, enabled: false,
    reason: "Rejected: dark-web out of scope" },
];
export function vettingPasses(s) {
  return !!(s && s.free && s.no_signup && s.no_spam && s.public_archived && s.tos_ok && s.health_probe);
}
export function sourceById(id) { return SOURCE_REGISTRY.find((s) => s.id === id) || null; }
/* Enabled = manifest enabled + vetting passes + kill switch not set
 * (env SOURCE_<ID>_ENABLED="false"). Circuit state is per-request:
 * 429/timeout upstream = didn't-answer, never zero, no retry storm. */
export function isSourceEnabled(env, id) {
  const s = sourceById(id);
  if (!s || !s.enabled || !vettingPasses(s)) return false;
  const kill = env && env["SOURCE_" + id.toUpperCase() + "_ENABLED"];
  return !(kill === "false" || kill === "0" || kill === false);
}
export function enabledSources(env, capability) {
  return SOURCE_REGISTRY.filter((s) => isSourceEnabled(env, s.id) &&
    (!capability || s.capabilities.includes(capability)));
}
