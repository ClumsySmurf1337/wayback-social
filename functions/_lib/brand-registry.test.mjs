// Brand registry tests: D1 augments brands.json, fallback never breaks.
// Run: node --test functions/_lib/brand-registry.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  loadBrand, listBrands, updateBrand, resetBrand,
  validateBrand, clearBrandCache,
} from "./brand-registry.js";
import { BRANDS } from "./brands.js";
import { onRequest as admin } from "../api/admin.js";

function fakeDB(seed = {}) {
  const rows = new Map(Object.entries(seed).map(([k, v]) => [k, {
    brand_key: k, name: v.name, data_json: JSON.stringify(v),
    version: 1, updated_at: 0,
  }]));
  return {
    rows,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.includes("WHERE brand_key")) return rows.get(args[0]) || null;
              return null;
            },
            async run() {
              if (sql.startsWith("INSERT INTO site_brands")) {
                const [key, name, data, now] = args;
                const prev = rows.get(key);
                rows.set(key, { brand_key: key, name, data_json: data,
                  version: (prev?.version || 0) + 1, updated_at: now });
              } else if (sql.startsWith("DELETE FROM site_brands")) {
                rows.delete(args[0]);
              }
              return { success: true };
            },
          };
        },
        async all() { return { results: [...rows.values()] }; },
      };
    },
  };
}

test("no DB binding -> static brand", async () => {
  clearBrandCache();
  assert.equal((await loadBrand({}, "app.deletedproof.northforgelabs.dev")).name, "DeletedProof");
  assert.equal((await loadBrand(undefined, "deletedproof.northforgelabs.dev")).name, "DeletedProof");
});

test("D1 row wins over static; other brands unaffected", async () => {
  clearBrandCache();
  const db = fakeDB({ app: { ...BRANDS.app, name: "ConsoleProof", tagline: "New tagline." } });
  const brand = await loadBrand({ DB: db }, "app.deletedproof.northforgelabs.dev");
  assert.equal(brand.name, "ConsoleProof");
  assert.equal(brand.tagline, "New tagline.");
  assert.equal(brand.seoTitle, BRANDS.app.seoTitle); // untouched fields keep snapshot
  assert.equal((await loadBrand({ DB: db }, "legal.deletedproof.northforgelabs.dev")).name, "PastProof");
});

test("missing table / invalid row / slow D1 -> static fallback", async () => {
  clearBrandCache();
  const broken = { prepare: () => ({ bind: () => ({ first: async () => { throw new Error("no such table: site_brands"); } }) }) };
  assert.equal((await loadBrand({ DB: broken }, "verify.deletedproof.northforgelabs.dev")).name, "HandleHistory");
  clearBrandCache();
  const invalid = fakeDB({ verify: { ...BRANDS.verify, name: "<script>x</script>" } });
  assert.equal((await loadBrand({ DB: invalid }, "verify.deletedproof.northforgelabs.dev")).name, "HandleHistory");
  clearBrandCache();
  const slow = { prepare: () => ({ bind: () => ({ first: () => new Promise((r) => setTimeout(() => r(null), 1000)) }) }) };
  const t0 = Date.now();
  assert.equal((await loadBrand({ DB: slow }, "osint.deletedproof.northforgelabs.dev")).name, "PostTrace");
  assert.ok(Date.now() - t0 < 900, "slow D1 must not stall branding");
});

test("validateBrand gates", () => {
  assert.equal(validateBrand(BRANDS.apex), null);
  assert.match(validateBrand({ ...BRANDS.apex, seoTitle: "short" }), /seoTitle/);
  assert.match(validateBrand({ ...BRANDS.apex, wordmarkHtml: "A<script>x</script>" }), /wordmarkHtml/);
  assert.match(validateBrand({ ...BRANDS.apex, accent: "red" }), /accent/);
  assert.match(validateBrand({ ...BRANDS.apex, canonical: "http://x.example/" }), /canonical/);
});

test("update/list/reset round-trip with version bump", async () => {
  clearBrandCache();
  const db = fakeDB({ apex: BRANDS.apex });
  const updated = await updateBrand(db, "apex", { name: "ArchiveCheck Pro" });
  assert.equal(updated.brand.name, "ArchiveCheck Pro");
  assert.equal(updated.version, 2);
  const listed = await listBrands(db);
  assert.equal(listed.find((b) => b.key === "apex").source, "d1");
  assert.equal(listed.find((b) => b.key === "app").source, "static");
  await assert.rejects(() => updateBrand(db, "apex", { name: "<b>x</b>" }), /name/);
  await assert.rejects(() => updateBrand(db, "nope", { name: "X" }), /brand_key/);
  const reset = await resetBrand(db, "apex");
  assert.equal(reset.brand.name, "DeletedProof");
  assert.equal((await listBrands(db)).find((b) => b.key === "apex").source, "static");
});

test("admin brand actions require secret, then work", async () => {
  clearBrandCache();
  const db = fakeDB({ apex: BRANDS.apex });
  const call = (body, secret) => admin({
    request: new Request("https://deletedproof.northforgelabs.dev/api/admin", {
      method: "POST",
      headers: { "content-type": "application/json", ...(secret ? { "x-admin-secret": secret } : {}) },
      body: JSON.stringify(body),
    }),
    env: { DB: db, ADMIN_SECRET: "test-secret" },
  });
  assert.equal((await call({ action: "brand_list" })).status, 401);
  const list = await (await call({ action: "brand_list" }, "test-secret")).json();
  assert.equal(list.brands.length, 5);
  const upd = await (await call(
    { action: "brand_update", brand_key: "apex", patch: { tagline: "Edited live." } },
    "test-secret")).json();
  assert.equal(upd.brand.tagline, "Edited live.");
  assert.equal((await loadBrand({ DB: db }, "deletedproof.northforgelabs.dev")).tagline, "Edited live.");
  const bad = await call(
    { action: "brand_update", brand_key: "apex", patch: { seoTitle: "x" } }, "test-secret");
  assert.equal(bad.status, 400);
});
