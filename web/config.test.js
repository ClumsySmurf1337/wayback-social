/* Regression: config.js must parse as a whole. A missing comma after
 * LICENCE (2026-12-21, #139) made the entire script a SyntaxError, so
 * WAYBACK_SOCIAL_CONFIG never loaded and preview pricing rendered
 * empty plan cards + a header-only chart while prod stayed fine.
 * Run: node web/config.test.js */
const assert = require("node:assert");
const fs = require("node:fs");
const vm = require("node:vm");
const sandbox = { window: {}, console };
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(__dirname + "/config.js", "utf-8"), sandbox);
const cfg = sandbox.window.WAYBACK_SOCIAL_CONFIG;
assert.ok(cfg, "WAYBACK_SOCIAL_CONFIG defined");
assert.strictEqual(cfg.CHECKOUT.provider, "stripe");
assert.ok(Array.isArray(cfg.PRICING) && cfg.PRICING.length >= 5, "PRICING cards present");
assert.ok(Array.isArray(cfg.FEATURE_CHART) && cfg.FEATURE_CHART.length >= 10, "FEATURE_CHART rows present");
assert.ok(!("demo_secret" in cfg.LICENCE), "no demo_secret ships (#139)");
assert.ok(cfg.ANALYTICS && cfg.CLERK && cfg.TURNSTILE, "keys after LICENCE still parse");
console.log("config.test.js: all checks passed");
