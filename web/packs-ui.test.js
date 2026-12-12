/* Run: node web/packs-ui.test.js */
"use strict";
const { formatBytes, packLine } = require("./packs-ui.js");
let failures = 0, checks = 0;
function check(label, actual, expected) {
  checks += 1;
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures += 1;
  console.log((ok ? "PASS" : "FAIL") + "  " + label + "  ->  " + JSON.stringify(actual));
}
check("bytes", formatBytes(512), "512 B");
check("kb", formatBytes(2048), "2.0 KB");
check("mb", formatBytes(3 * 1024 * 1024), "3.0 MB");
check("bad size", formatBytes(NaN), "—");
const p = { sha256: "abcdef0123456789", size: 1048576,
  uploaded_at: 1765000000, expires_at: 1796536000, expired: false };
check("pack line kept", /Pack abcdef01… · 1\.0 MB · uploaded \d{4}-\d{2}-\d{2} · kept until/.test(packLine(p)), true);
check("pack line expired", /· expired /.test(packLine({ ...p, expired: true })), true);
console.log("\npacks-ui: " + (checks - failures) + "/" + checks + " checks passed");
process.exit(failures ? 1 : 0);
