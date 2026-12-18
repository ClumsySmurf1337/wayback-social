// Track C quality edges 2026-12-17: host x tier x search-state pure logic.
// No network/secrets. Run: node --test tests/quality_20261217_edge_matrix.test.mjs
// NOTE: filename is intentionally quality_-prefixed (track ownership), so
// pytest/CI glob discovery does NOT pick it up — scripts/quality_20261217_run.py
// runs it explicitly. Wiring it into .github/workflows/ci.yml is a parent step.
import test from "node:test";
import assert from "node:assert/strict";
import { BRANDS, BRAND_HOSTS, resolveBrand, previewBrand, isStagingHost, getBrand }
  from "../functions/_lib/brands.js";
import { validateBrand, mergeBrand } from "../functions/_lib/brand-registry.js";
import { CAPS, normalizeTier, tierAtLeast, tierGate, clampLimit,
  clampFromDate, corsOrigin, corsHeaders, searchCacheControl, appendSearchVary }
  from "../functions/_lib/tier.js";
import { limitFor, bucketKeys, RATE_LIMITS_PER_HOUR } from "../functions/_lib/rate-limit.js";
import { BROAD_NETWORKS, broadGate, broadHeaders } from "../functions/_lib/broad-gate.js";

const req = (headers, url = "https://archivecheck.northforgelabs.dev/api/cdx") => ({
  url, headers: { get: (n) => headers[n.toLowerCase()] ?? null },
});

// --- Host matrix: 5 prod + 4 legacy + preview + local + unknown/spoof ---
test("host matrix: subdomain matches brand for all 5 prod hosts", () => {
  const want = {
    "archivecheck.northforgelabs.dev": ["apex", "ArchiveCheck"],
    "deletedproof.northforgelabs.dev": ["app", "DeletedProof"],
    "handlehistory.northforgelabs.dev": ["verify", "HandleHistory"],
    "posttrace.northforgelabs.dev": ["osint", "PostTrace"],
    "pastproof.northforgelabs.dev": ["legal", "PastProof"],
  };
  for (const [host, [key, name]] of Object.entries(want)) {
    assert.equal(resolveBrand(host), key, host);
    assert.equal(getBrand(host).name, name, host);
    assert.equal(BRAND_HOSTS[host], key, host);
  }
});

test("host matrix: legacy hosts, www, case and port all resolve", () => {
  assert.equal(resolveBrand("app.deletedproof.northforgelabs.dev"), "app");
  assert.equal(resolveBrand("verify.deletedproof.northforgelabs.dev"), "verify");
  assert.equal(resolveBrand("osint.deletedproof.northforgelabs.dev"), "osint");
  assert.equal(resolveBrand("legal.deletedproof.northforgelabs.dev"), "legal");
  assert.equal(resolveBrand("www.deletedproof.northforgelabs.dev"), "app");
  assert.equal(resolveBrand("DELETEDPROOF.NORTHFORGELABS.DEV"), "app");
  assert.equal(resolveBrand("handlehistory.northforgelabs.dev:443"), "verify");
});

test("host matrix: unknown, spoof-suffix and empty fall back to apex", () => {
  for (const host of ["", null, undefined, "localhost", "127.0.0.1",
    "deletedproof.northforgelabs.dev.evil.com",
    "xdeletedproof.northforgelabs.dev",
    "deletedproof.pages.dev.evil.com", "example.com"]) {
    assert.equal(resolveBrand(host), "apex", String(host));
  }
  // KNOWN GAP (characterization, sev4): trailing-dot FQDN is a valid DNS
  // name for the same host but resolves to apex, i.e. wrong brand.
  assert.equal(resolveBrand("deletedproof.northforgelabs.dev."), "apex");
});

test("preview brand override only on staging hosts, first valid wins", () => {
  assert.equal(resolveBrand("develop.deletedproof.pages.dev"), "apex"); // preview = ArchiveCheck
  assert.equal(resolveBrand("develop.deletedproof.pages.dev", "?brand=legal"), "legal");
  assert.equal(resolveBrand("localhost:8000", "?x=1&brand=osint"), "osint");
  assert.equal(previewBrand("localhost", "?brand=legal&brand=app"), "legal");
  assert.equal(previewBrand("localhost", "?brand=LEGAL"), null);
  assert.equal(previewBrand("localhost", "?brand=legalx"), null);
  assert.equal(previewBrand("localhost", "?brand="), null);
  assert.equal(previewBrand("deletedproof.northforgelabs.dev", "?brand=legal"), null);
  assert.equal(isStagingHost("develop.deletedproof.pages.dev:443"), true);
  assert.equal(isStagingHost("deletedproof.pages.dev"), false);
  assert.equal(isStagingHost("x.deletedproof.pages.dev.evil.com"), false);
  assert.equal(isStagingHost("localhost.evil.com"), false);
});

// --- Brand registry merge/validate edges (D1 row is untrusted input) ---
test("mergeBrand: key cannot be overridden, unknown fields dropped", () => {
  const merged = mergeBrand(BRANDS.apex, { key: "app", evil: "<script>", name: "Renamed" });
  assert.equal(merged.key, "apex");
  assert.equal(merged.evil, undefined);
  assert.equal(merged.name, "Renamed");
  assert.equal(mergeBrand(BRANDS.apex, null), null);
  assert.equal(mergeBrand(BRANDS.apex, "nope"), null);
});

test("mergeBrand: legacy icon + host normalization, partial theme", () => {
  const m = mergeBrand(BRANDS.app, {
    faviconIco: "/favicon-app.ico", appleTouchIcon: "/apple-touch-app.png",
    canonical: "https://app.deletedproof.northforgelabs.dev/",
    ogImage: "https://app.deletedproof.northforgelabs.dev/og-app.png",
    theme: { bg: "#000000" },
  });
  assert.equal(m.faviconIco, "/favicon-app.svg");
  assert.equal(m.appleTouchIcon, "/apple-touch-app.svg");
  assert.equal(m.canonical, "https://deletedproof.northforgelabs.dev/");
  assert.equal(m.theme.bg, "#000000");
  assert.equal(m.theme.accent, BRANDS.app.theme.accent); // untouched theme fields keep static
  const apex = mergeBrand(BRANDS.apex, { canonical: "https://deletedproof.northforgelabs.dev/" });
  assert.equal(apex.canonical, "https://archivecheck.northforgelabs.dev/");
});

test("validateBrand: injection and shape gates", () => {
  assert.equal(validateBrand(BRANDS.apex), null);
  assert.match(validateBrand({ ...BRANDS.apex, name: "<b>x</b>" }), /name/);
  assert.match(validateBrand({ ...BRANDS.apex, wordmarkHtml: "A<span onclick=x>y</span>" }), /wordmarkHtml/);
  assert.match(validateBrand({ ...BRANDS.apex, wordmarkHtml: "A<span>B</span><span>C</span>" }), /wordmarkHtml/);
  assert.match(validateBrand({ ...BRANDS.apex, preset: "nope" }), /preset/);
  assert.match(validateBrand({ ...BRANDS.apex, favicon: "https://evil.example/x.svg" }), /favicon/);
  assert.match(validateBrand({ ...BRANDS.apex, theme: { ...BRANDS.apex.theme, accent: "#000000" } }), /theme\.accent/);
  assert.match(validateBrand(null), /object/);
  assert.match(validateBrand([BRANDS.apex]), /object/);
  // KNOWN GAP (characterization, sev4): traversal path passes the
  // root-relative regex; browsers normalize it, admin-only write path.
  assert.equal(validateBrand({ ...BRANDS.apex, favicon: "/../../etc/passwd" }), null);
});

// --- Tier matrix: free/starter/pro/studio/bundle/unknown ---
test("tier normalization and ranking never throw, unknown = free", () => {
  assert.equal(normalizeTier("bundle"), "studio");
  assert.equal(normalizeTier("PRO"), "pro");
  assert.equal(normalizeTier("enterprise"), "free");
  assert.equal(normalizeTier(null), "free");
  assert.equal(normalizeTier(" Pro "), "free"); // KNOWN GAP sev4: no trim
  assert.equal(tierAtLeast("studio", "pro"), true);
  assert.equal(tierAtLeast("free", "starter"), false);
  // KNOWN GAP (characterization, sev3 design): unknown minimum tier
  // normalizes to free, so a typo'd gate fails OPEN.
  assert.equal(tierAtLeast("free", "enterprise"), true);
  assert.equal(tierGate({ tier: "free" }, "unknown_feature", "X"), null);
});

test("tierGate: exact boundary per feature, flag rides along", () => {
  assert.equal(tierGate({ tier: "starter" }, "deleted_diff", "Diff"), null);
  assert.equal(tierGate({ tier: "pro" }, "keyword_search", "Keyword"), null);
  const gate = tierGate({ tier: "starter", flag: "licence_suspended" }, "keyword_search", "Keyword");
  assert.equal(gate.status, 403);
  assert.equal(gate.body.required_tier, "pro");
  assert.equal(gate.body.flag, "licence_suspended");
  assert.ok(CAPS.free.archive_limit < CAPS.starter.archive_limit);
  assert.ok(CAPS.pro.archive_limit < CAPS.studio.archive_limit);
  assert.equal(CAPS.pro.find_networks, 14);
  assert.equal(CAPS.studio.find_networks, 14);
});

test("clampLimit: malformed = null (400), over-cap clamps, absent defaults", () => {
  const caps = CAPS.free; // archive_limit 10
  assert.equal(clampLimit(null, caps), 10); // min(50, cap)
  assert.equal(clampLimit("", caps), 10);
  assert.equal(clampLimit("5", caps), 5);
  assert.equal(clampLimit("99999", caps), 10);
  for (const bad of ["0", "-1", "1.5", "abc", "NaN", Infinity, -Infinity]) {
    assert.equal(clampLimit(bad, caps), null, String(bad));
  }
  assert.equal(clampLimit("0x10", CAPS.pro), null); // hex rejected (Track A strict clamp)
});

test("clampFromDate: free floor is 2y, paid untouched, boundary kept", () => {
  const now = new Date("2026-12-17T00:00:00Z");
  assert.equal(clampFromDate("free", "", now), "20241217");
  assert.equal(clampFromDate("free", "20200101", now), "20241217");
  assert.equal(clampFromDate("free", "20241217", now), "20241217");
  assert.equal(clampFromDate("free", "20250101", now), "20250101");
  assert.equal(clampFromDate("starter", "20200101", now), "20200101");
  assert.equal(clampFromDate("pro", "", now), "");
  // Leap-day floor clamps to Feb 28 two years back (Track A fix).
  assert.equal(clampFromDate("free", "", new Date("2028-02-29T12:00:00Z")), "20260228");
});

// --- CORS + cache: credentialed answers must never be shared-cached ---
test("corsOrigin: own hosts only, spoofs and null origin rejected", () => {
  const ok = (o) => corsOrigin(req({ origin: o }));
  assert.equal(ok("https://deletedproof.northforgelabs.dev"), "https://deletedproof.northforgelabs.dev");
  assert.equal(ok("https://develop.deletedproof.pages.dev"), "https://develop.deletedproof.pages.dev");
  assert.equal(ok("http://localhost:8000"), "http://localhost:8000");
  assert.equal(ok("https://deletedproof.northforgelabs.dev.evil.com"), null);
  assert.equal(ok("https://evil-deletedproof.pages.dev"), null);
  assert.equal(ok("null"), null);
  assert.equal(ok(""), null);
  assert.deepEqual(corsHeaders(req({ origin: "https://evil.example" })), {});
});

test("searchCacheControl: any credential/broad header forces no-store", () => {
  assert.equal(searchCacheControl(req({}), true), "public, max-age=300");
  assert.equal(searchCacheControl(req({}), false), "no-store");
  for (const h of ["authorization", "x-licence-key", "x-broad-session"]) {
    assert.equal(searchCacheControl(req({ [h]: "x" }), true), "no-store", h);
  }
  const headers = new Headers({ vary: "Origin" });
  appendSearchVary(headers);
  assert.match(headers.get("vary"), /^Origin, Authorization/);
});

// --- Rate limit + broad gate pure edges ---
test("limitFor: anonymous < free < paid, admin uncapped, unknown = free", () => {
  assert.equal(limitFor(null), RATE_LIMITS_PER_HOUR.anonymous);
  assert.equal(limitFor({ source: "anonymous", tier: "studio" }), 600);
  assert.equal(limitFor({ source: "clerk", tier: "free" }), 1200);
  assert.equal(limitFor({ source: "clerk", tier: "nope" }), 1200);
  assert.equal(limitFor({ source: "clerk", tier: "studio", admin: true }), Infinity);
});

test("bucketKeys: IP is hashed, never raw; licence bucket added", async () => {
  const keys = await bucketKeys(req({ "cf-connecting-ip": "203.0.113.7" }),
    { licenceKeyHash: "abc123" });
  assert.equal(keys.length, 2);
  assert.match(keys[0], /^ip:[0-9a-f]{64}$/);
  assert.ok(!keys.join(" ").includes("203.0.113.7"));
  assert.equal(keys[1], "lic:abc123");
  assert.deepEqual(await bucketKeys(req({}), null), []);
  // x-forwarded-for is caller-spoofable: ignored, no bucket minted.
  const xff = await bucketKeys(req({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }), null);
  assert.deepEqual(xff, []);
});

test("broadGate: no session = open, bad network/no DB = locked count-only", async () => {
  assert.equal(BROAD_NETWORKS.size, 14);
  assert.deepEqual(await broadGate({}, req({}), 7),
    { locked: false, lockedCount: 0, allowRows: 7 });
  const badNet = await broadGate({ DB: {} },
    req({ "x-broad-session": "s1", "x-broad-network": "myspace" }), 7);
  assert.deepEqual(badNet, { locked: true, lockedCount: 7, allowRows: 0 });
  const noDb = await broadGate({},
    req({ "x-broad-session": "s1", "x-broad-network": "x" }), 0);
  assert.deepEqual(noDb, { locked: true, lockedCount: 0, allowRows: 0 });
  assert.deepEqual(broadHeaders({ lockedCount: 3 }),
    { "x-locked-count": "3", "x-broad-locked": "1" });
  assert.deepEqual(broadHeaders({ lockedCount: 0 }), {});
  assert.deepEqual(broadHeaders(null), {});
});
