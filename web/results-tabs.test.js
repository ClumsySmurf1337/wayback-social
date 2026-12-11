/* Node test for web/results-tabs.js pure helpers.
 * Run: node web/results-tabs.test.js */
"use strict";
const { tabCounts, lockedCount, rowVisible } = require("./results-tabs.js");
let failures = 0, checks = 0;
function check(label, actual, expected) {
  checks += 1;
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures += 1;
  console.log((ok ? "PASS" : "FAIL") + "  " + label + "  ->  " + JSON.stringify(actual) +
    (ok ? "" : "  (expected " + JSON.stringify(expected) + ")"));
}
check("counts mix", tabCounts(["deleted", "live", "unknown", "deleted"]),
  { all: 4, deleted: 2, live: 1, unknown: 1 });
check("counts empty", tabCounts([]), { all: 0, deleted: 0, live: 0, unknown: 0 });
check("unknown never counted deleted", tabCounts(["unknown", ""]).deleted, 0);
check("free locked = total-shown", lockedCount(67, 10, "free"), 57);
check("paid never locked", lockedCount(67, 10, "starter"), 0);
check("no lock when all shown", lockedCount(8, 10, "free"), 0);
check("all tab shows unknown", rowVisible("unknown", "all", "free"), true);
check("deleted tab locked for free", rowVisible("deleted", "deleted", "free"), false);
check("deleted tab filters paid", rowVisible("deleted", "deleted", "pro"), true);
check("deleted tab hides live", rowVisible("live", "deleted", "pro"), false);
check("live tab shows live", rowVisible("live", "live", "free"), true);
check("network tab shows all", rowVisible("unknown", "network", "free"), true);
console.log("\nresults-tabs: " + (checks - failures) + "/" + checks + " checks passed");
process.exit(failures ? 1 : 0);
