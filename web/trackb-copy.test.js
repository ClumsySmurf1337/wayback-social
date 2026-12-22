/* Track B copy/UI tests (2026-12-21): #90 empty/zero/error states,
 * #84 pricing repeats, #140 minor-cap disclosure, #136 device-local
 * history labelling. Single foundation: same copy every brand/host
 * (brand/color only) — no per-brand strings are asserted or added.
 * Run: node web/trackb-copy.test.js (no deps, no browser). */
"use strict";
const fs = require("fs");
const path = require("path");
let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log("PASS  " + name); }
  else { failed++; console.log("FAIL  " + name + (extra ? "  ->  " + extra : "")); }
}
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const pricing = read("pricing.html");
const pricingUi = read("pricing-ui.js");
const research = read("research.html");
const dashboard = read("dashboard.html");
const modes = read("modes.js");
const packsUi = read("packs-ui.js");
const yaml = fs.readFileSync(path.join(__dirname, "..", "pricing.yaml"), "utf8");

/* --- #140 caps: numbers in copy == numbers code enforces --- */
const B = require("./batch.js");
const D = require("./diff.js");
const cloud = require("./cloud-pack.js");
check("#140 diff cap is 100/run in code", D.DIFF_MAX_CAPTURES === 100);
check("#140 batch preview is 5/target in code", B.BATCH_PREVIEW_ROWS === 5);
check("#140 broad samples 3/network in code",
  /const SAMPLES_PER_NETWORK = 3;/.test(modes) &&
  /slice\(0, SAMPLES_PER_NETWORK\)/.test(modes));
check("#140 cloud pack cap 10MB in code", cloud.MAX_PACK_BYTES === 10 * 1024 * 1024);
check("#140 cloud quota note matches pricing.yaml quotas",
  /free:\s*5/.test(yaml) && /starter:\s*20/.test(yaml) &&
  /pro:\s*50/.test(yaml) && /studio:\s*100/.test(yaml) &&
  /Free 5 · Starter 20 · Pro 50 · Studio 100/.test(cloud.quotaNote()) &&
  /10 MB max per pack/.test(cloud.quotaNote()), cloud.quotaNote());
check("#140 pricing discloses all four minor caps once",
  /newest 100 captures per run/.test(pricing) &&
  /previews show 5 captures per target/.test(pricing) &&
  /newest 3 captures per network/.test(pricing) &&
  /cloud packs are 10 MB max each/.test(pricing));
check("#140 research discloses diff + batch caps before running",
  /newest 100 captures/.test(research) &&
  /preview shows 5 captures per target/.test(research));
check("#140 diff final status states cap + omitted older captures",
  /diff cap/.test(read("diff.js")) &&
  /older captures beyond that were not checked/.test(read("diff.js")));
check("#140 batch preview states omitted rows are in download",
  /are in the CSV\/JSON download, not omitted/.test(read("batch.js")));
check("#140 broad heading states showing X of Y + full-list next step",
  /showing newest \$\{p\.samples\.length\} of \$\{p\.count\}/.test(modes));
check("#140 packs quota states cap + used-up next step, never undefined",
  /10 MB max per pack/.test(packsUi) &&
  /quota used up; it resets next month/.test(packsUi) &&
  /q\.used == null \|\| q\.included == null/.test(packsUi));

/* --- #90 empty != didn't-answer != stopped, with next steps --- */
check("#90 batch clean empty has next step",
  /No captures for this target\. Check the spelling/.test(B.batchEmptyLine({})));
check("#90 batch failed is not confirmed empty",
  /not a confirmed empty/.test(B.batchEmptyLine({ failed: true })) &&
  !/^No captures/.test(B.batchEmptyLine({ failed: true })));
check("#90 batch partial failure is not confirmed empty",
  /not a confirmed empty/.test(B.batchEmptyLine({ partsFailed: 2 })));
check("#90 broad empty splits failed/stopped/clean",
  /not a confirmed empty result\. Retry in a minute, or search one network/.test(modes) &&
  /Search stopped before any captures were found/.test(modes) &&
  /No captures found for @/.test(modes));
check("#90 broad empty/failed does not record device history",
  /if \(found\.length\) \{\s*recordHistory\("broad"/.test(modes));
check("#90 diff zero posts is not 'no deleted posts'",
  /No posts found to check/.test(read("diff.js")) &&
  /nothing was marked deleted/.test(read("diff.js")));
check("#90 batch empty input + empty downloads say next step",
  /Add at least one target first/.test(read("batch.js")) &&
  /Nothing to download yet/.test(read("batch.js")) &&
  /Nothing to download yet/.test(read("diff.js")));
check("#90 packs errors have next step, no bare 'unknown error'",
  !/say\("[^"]*unknown error/.test(packsUi) &&
  /does not mean your packs are gone/.test(packsUi));
check("#90 citations/filter empty states have next step",
  /Nothing to cite yet — run a search/.test(read("citations.js")) &&
  /clear a filter or pick All/.test(read("results-tabs.js")));

/* --- #84 pricing repeats simplified, prices/caps exact --- */
check("#84 launch note not repeated on every card",
  !/LAUNCH_NOTE/.test(pricingUi.split("function renderPlans")[1].split("function renderSubscription")[0]) &&
  /Launch price:<\/b>/.test(pricingUi));
check("#84 top-up stated once (no repeat list)",
  (pricing.match(/500/g) || []).length === 2 &&
  !/<li>500 text-fetch credits<\/li>/.test(pricing));
check("#84 trial strip keeps trial/pass terms, shorter",
  /once per account/.test(pricing) && /No card for the trial/.test(pricing) &&
  /never auto-renew or auto-charge/.test(pricing) &&
  pricing.length < 12500, "pricing.html bytes=" + pricing.length);
check("#84 compare intro no longer restates Studio caps",
  !/Studio is a finite pack: 10 evidence-pack reports, batch searches of 200/.test(pricing));

/* --- #136 device-local history labelled everywhere it appears --- */
const devicePhrase = /on this device/;
check("#136 dashboard sub/KPI/recent/clear all labelled",
  /Recent searches and the search count below are on this device only/.test(dashboard) &&
  /web searches this month, on this device/.test(dashboard) &&
  /Recent searches on this device/.test(dashboard) &&
  /Clear history on this device/.test(dashboard) &&
  /do not follow your account to other devices/.test(dashboard));
check("#136 pricing + guides + trust + privacy labelled",
  devicePhrase.test(pricing) &&
  /do not follow your account/.test(read("guides/index.html")) &&
  /do not follow your account/.test(read("trust.html")) &&
  /do not follow your account/.test(read("privacy.html")));
check("#136 plan/packs still said to follow account (distinct states)",
  /plan and cloud packs follow your account/.test(dashboard) &&
  /your plan and cloud packs do/.test(pricing));

console.log("\ntrackb-copy.test.js: " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
