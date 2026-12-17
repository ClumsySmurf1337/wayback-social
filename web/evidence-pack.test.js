/* Run: node web/evidence-pack.test.js — #118 route decision:
 * signed-in and stored-key builds always count server-side;
 * neither is refused. No localStorage allowance path exists. */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const { evidenceRoute } = require("./evidence-pack.js");

assert.strictEqual(evidenceRoute(true, true), "account");
assert.strictEqual(evidenceRoute(true, false), "account");
assert.strictEqual(evidenceRoute(false, true), "licence");
assert.strictEqual(evidenceRoute(false, false), "none");

const src = fs.readFileSync(__dirname + "/evidence-pack.js", "utf8");
assert.ok(!src.includes("logReport(localStorage"),
  "pack build must not count in localStorage (#118)");
assert.ok(src.includes('fetch("/api/evidence-usage"'),
  "pack build must consume the server allowance");
console.log("evidence-pack: 6/6 checks passed");
