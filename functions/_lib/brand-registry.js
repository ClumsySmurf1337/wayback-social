// D1-backed site-names/brands registry (migration 0013).
//
// AUGMENTS web/brands.json, never replaces it: brands.json (via the
// generated functions/_lib/brands.js) stays the deploy-time source of
// truth and the fallback for every failure mode. D1 rows hold a full
// brand snapshot seeded from brands.json; once seeded, a D1 row wins
// over the static copy so a name/tagline/theme can change without a
// deploy (admin actions in functions/api/admin.js). If D1 is
// unbound, the table/row is missing, the row is invalid, or the read
// is slow, the static brand is served — branding can never break
// because the registry is down.
//
// Reads are cached per-isolate for 60s (negative results 15s), so
// the middleware adds at most one small D1 query per brand per
// minute per isolate, and an admin edit lands within ~60s.
import { BRANDS, getBrand, resolveBrand } from "./brands.js";

export const BRAND_KEYS = Object.keys(BRANDS);
const CACHE_TTL_MS = 60_000;
const NEGATIVE_TTL_MS = 15_000;
const READ_TIMEOUT_MS = 300;
const cache = new Map(); // key -> { brand, expires }

const STRING_FIELDS = {
  name: [1, 40], tagline: [1, 200], hero: [1, 200],
  seoTitle: [30, 70], metaDescription: [50, 160],
  dashboardTitle: [1, 80], footer: [1, 300], jsonLdName: [1, 80],
};
const THEME_FIELDS = ["accent", "bg", "ink", "muted", "surface", "text"];
const PRESETS = [null, "catfish", "journalist", "legal", "brand", "hiring", "relationship", "researcher"];
const HEX = /^#[0-9a-fA-F]{6}$/;

function isHttpsUrl(v) {
  try { return new URL(v).protocol === "https:"; } catch { return false; }
}

/** Validate a full brand object. Returns an error string or null.
 *  Same gates as brands.json (seoTitle/metaDescription lengths from
 *  scripts/seo_check.py) plus injection guards: wordmarkHtml is the
 *  only field injected as HTML, so it may contain text and at most
 *  one attribute-less <span>…</span>, nothing else. */
export function validateBrand(brand) {
  if (!brand || typeof brand !== "object" || Array.isArray(brand)) {
    return "brand must be an object";
  }
  for (const [field, [min, max]] of Object.entries(STRING_FIELDS)) {
    const v = brand[field];
    if (typeof v !== "string" || v.length < min || v.length > max) {
      return `${field} must be a string of ${min}-${max} chars`;
    }
    if (/[<>]/.test(v)) return `${field} must not contain < or >`;
  }
  if (!HEX.test(brand.accent || "")) return "accent must be #rrggbb";
  if (!brand.theme || typeof brand.theme !== "object") return "theme required";
  for (const f of THEME_FIELDS) {
    if (!HEX.test(brand.theme[f] || "")) return `theme.${f} must be #rrggbb`;
  }
  if (brand.theme.accent !== brand.accent) return "theme.accent must equal accent";
  if (!isHttpsUrl(brand.canonical)) return "canonical must be an https URL";
  if (!isHttpsUrl(brand.ogImage)) return "ogImage must be an https URL";
  for (const f of ["favicon", "faviconIco", "appleTouchIcon", "manifest"]) {
    if (!/^\/[A-Za-z0-9._/-]+$/.test(brand[f] || "")) {
      return `${f} must be a root-relative path`;
    }
  }
  if (!PRESETS.includes(brand.preset ?? null)) return "preset not recognised";
  const wm = brand.wordmarkHtml;
  if (typeof wm !== "string" || wm.length > 80 ||
      !/^[^<>]*(<span>[^<>]*<\/span>)?[^<>]*$/.test(wm)) {
    return "wordmarkHtml may contain text and one plain <span> only";
  }
  return null;
}

/** Merge a validated D1 snapshot over the static brand. Unknown
 *  fields in the row are dropped; `key` always stays the static key. */
export function mergeBrand(staticBrand, rowData) {
  if (!rowData || typeof rowData !== "object") return null;
  const merged = { ...staticBrand };
  for (const f of [...Object.keys(STRING_FIELDS), "accent", "canonical",
    "ogImage", "favicon", "faviconIco", "appleTouchIcon", "manifest",
    "preset", "wordmarkHtml"]) {
    if (f in rowData) merged[f] = rowData[f];
  }
  if (rowData.theme && typeof rowData.theme === "object") {
    merged.theme = { ...staticBrand.theme };
    for (const f of THEME_FIELDS) {
      if (f in rowData.theme) merged.theme[f] = rowData.theme[f];
    }
  }
  merged.key = staticBrand.key;
  // Legacy D1 seeds point at binary icons (/favicon-*.ico,
  // /apple-touch-*.png) that never deployed (UTF-8 snapshot push
  // cannot carry binaries; they 404 live, 2026-12-16). The deployed
  // icons are the SVG forms, so normalise those two fields on read:
  // an untouched stale seed then serves live icons even before
  // migration 0015 refreshes the row. Other fields (name/title)
  // still come from D1 exactly as stored.
  if (/^\/favicon-[a-z]+\.ico$/.test(merged.faviconIco || "")) {
    merged.faviconIco = merged.faviconIco.replace(/\.ico$/, ".svg");
  }
  // Legacy D1 seeds carry pre-2026-12-17 hosts; subdomain now
  // matches brand, so normalise canonical/ogImage on read.
  const LEGACY_HOSTS = [
    ["app.deletedproof.northforgelabs.dev", "deletedproof.northforgelabs.dev"],
    ["verify.deletedproof.northforgelabs.dev", "handlehistory.northforgelabs.dev"],
    ["osint.deletedproof.northforgelabs.dev", "posttrace.northforgelabs.dev"],
    ["legal.deletedproof.northforgelabs.dev", "pastproof.northforgelabs.dev"],
  ];
  for (const f of ["canonical", "ogImage"]) {
    if (typeof merged[f] === "string") {
      for (const [oldHost, newHost] of LEGACY_HOSTS) {
        merged[f] = merged[f].replace(oldHost, newHost);
      }
      if (merged.key === "apex") {
        merged[f] = merged[f].replace(
          "deletedproof.northforgelabs.dev", "archivecheck.northforgelabs.dev");
      }
    }
  }
  if (/^\/apple-touch-[a-z]+\.png$/.test(merged.appleTouchIcon || "")) {
    merged.appleTouchIcon = merged.appleTouchIcon.replace(/\.png$/, ".svg");
  }
  return validateBrand(merged) ? null : merged;
}

async function readRow(db, key) {
  const row = await db.prepare(
    "SELECT data_json FROM site_brands WHERE brand_key = ?",
  ).bind(key).first();
  if (!row) return null;
  return mergeBrand(BRANDS[key], JSON.parse(row.data_json));
}

/** Brand for a request: D1 row if present/valid/fast, else static.
 *  Never throws. */
export async function loadBrand(env, hostname, search) {
  const key = resolveBrand(hostname, search);
  const fallback = BRANDS[key] || BRANDS.apex;
  if (!env || !env.DB) return fallback;
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.brand;
  try {
    const brand = await Promise.race([
      readRow(env.DB, key),
      new Promise((resolve) => setTimeout(() => resolve(undefined), READ_TIMEOUT_MS)),
    ]);
    if (brand === undefined) return fallback; // slow D1: don't cache, retry next time
    const resolved = brand || fallback;
    cache.set(key, {
      brand: resolved,
      expires: Date.now() + (brand ? CACHE_TTL_MS : NEGATIVE_TTL_MS),
    });
    return resolved;
  } catch {
    cache.set(key, { brand: fallback, expires: Date.now() + NEGATIVE_TTL_MS });
    return fallback;
  }
}

export function clearBrandCache(key) {
  if (key) cache.delete(key); else cache.clear();
}

/** Admin: every brand with its source (d1 vs static fallback). */
export async function listBrands(db) {
  const rows = await db.prepare(
    "SELECT brand_key, data_json, version, updated_at FROM site_brands",
  ).all();
  const byKey = new Map((rows?.results || []).map((r) => [r.brand_key, r]));
  return BRAND_KEYS.map((key) => {
    const row = byKey.get(key);
    let brand = null;
    try { brand = row && mergeBrand(BRANDS[key], JSON.parse(row.data_json)); } catch { /* invalid row */ }
    return {
      key,
      source: brand ? "d1" : "static",
      version: row?.version ?? null,
      updated_at: row?.updated_at ?? null,
      brand: brand || BRANDS[key],
    };
  });
}

/** Admin: patch one brand. Validates the merged result before
 *  writing; returns {brand, version} or throws Error(message). */
export async function updateBrand(db, key, patch) {
  if (!BRANDS[key]) throw new Error(`brand_key must be one of: ${BRAND_KEYS.join(", ")}`);
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    throw new Error("patch must be an object of brand fields");
  }
  const current = (await listBrands(db)).find((b) => b.key === key).brand;
  const merged = mergeBrand(current, patch);
  if (!merged) {
    // Re-run validation on a naive merge to surface the real reason.
    const naive = { ...current, ...patch, theme: { ...current.theme, ...(patch.theme || {}) } };
    throw new Error(validateBrand(naive) || "invalid brand patch");
  }
  const now = Math.floor(Date.now() / 1000);
  await db.prepare(
    `INSERT INTO site_brands (brand_key, name, data_json, version, updated_at)
     VALUES (?, ?, ?, 1, ?)
     ON CONFLICT(brand_key) DO UPDATE SET
       name = excluded.name, data_json = excluded.data_json,
       version = site_brands.version + 1, updated_at = excluded.updated_at`,
  ).bind(key, merged.name, JSON.stringify(merged), now).run();
  clearBrandCache(key);
  const row = await db.prepare(
    "SELECT version FROM site_brands WHERE brand_key = ?",
  ).bind(key).first();
  return { brand: merged, version: row?.version ?? null, updated_at: now };
}

/** Admin: drop the D1 row; the static brands.json copy takes over. */
export async function resetBrand(db, key) {
  if (!BRANDS[key]) throw new Error(`brand_key must be one of: ${BRAND_KEYS.join(", ")}`);
  await db.prepare("DELETE FROM site_brands WHERE brand_key = ?").bind(key).run();
  clearBrandCache(key);
  return { brand: BRANDS[key] };
}

export { getBrand };
