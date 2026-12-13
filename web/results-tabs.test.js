/* Node test for web/results-tabs.js pure helpers.
 * Run: node web/results-tabs.test.js */
"use strict";
const { tabCounts, lockedCount, rowVisible, facetCounts, facetMatch, nextTabIndex } =
  require("./results-tabs.js");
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
const items = [
  { network: "x", status: "deleted", year: "2024" },
  { network: "x", status: "live", year: "2024" },
  { network: "instagram", status: "unknown", year: 2023 },
  { network: "", status: null, year: "" },
  null,
];
check("facet counts mix, missing skipped", facetCounts(items), {
  network: { x: 2, instagram: 1 },
  status: { deleted: 1, live: 1, unknown: 1 },
  year: { 2024: 2, 2023: 1 },
});
check("facet counts empty", facetCounts([]), { network: {}, status: {}, year: {} });
check("facet counts no items", facetCounts(), { network: {}, status: {}, year: {} });
const none = { network: null, status: null, year: null };
check("facet nulls pass", facetMatch(items[0], none), true);
check("facet no active passes", facetMatch(items[0], null), true);
check("facet all match", facetMatch(items[0],
  { network: "x", status: "deleted", year: "2024" }), true);
check("facet one mismatch hides", facetMatch(items[0],
  { network: "x", status: "live", year: null }), false);
check("facet numeric year matches string", facetMatch(items[2],
  { network: null, status: null, year: "2023" }), true);
check("facet missing value never matches", facetMatch(items[3],
  { network: null, status: null, year: "2024" }), false);
check("facet empty active passes", facetMatch(items[3],
  { network: "", status: "", year: "" }), true);
check("arrow right wraps", nextTabIndex("ArrowRight", 2, 3), 0);
check("arrow left wraps", nextTabIndex("ArrowLeft", 0, 3), 2);
check("home", nextTabIndex("Home", 2, 3), 0);
check("end", nextTabIndex("End", 0, 3), 2);
check("other key ignored", nextTabIndex("Enter", 0, 3), -1);
console.log("\nresults-tabs: " + (checks - failures) + "/" + checks + " checks passed");
process.exit(failures ? 1 : 0);
