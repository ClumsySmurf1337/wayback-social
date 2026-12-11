/* Node test for web/state.js — the cross-page rows bridge.
 * Run:  node web/state.test.js   (exit 0 = pass)
 * Covers: save/load round-trip, 500-row cap, corrupt/missing entry
 * reads as null, and the per-source filter (all/unknown = untouched,
 * per-archive = only that archive's rows, nets/sources stay aligned).
 */
const assert = require("node:assert");

function fakeStorage() {
  const data = {};
  return {
    getItem(k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem(k, v) { data[k] = String(v); },
    removeItem(k) { delete data[k]; },
    _data: data,
  };
}

const storage = fakeStorage();
globalThis.sessionStorage = storage;
delete require.cache[require.resolve("./state.js")];
const WS_STATE = require("./state.js");

let passed = 0;
function check(label, actual, expected) {
  assert.deepStrictEqual(actual, expected, label);
  passed += 1;
}

const rows = [
  ["com,twitter)/jack/status/20", "20210101000000", "https://twitter.com/jack/status/20", "text/html", "200", "A", "1"],
  ["twitter.com/jack/status/22", "20220102000000", "https://twitter.com/jack/status/22", "text/html", "200", "C", "1"],
  ["ghostarchive.org/x", "20230101000000", "https://x.com/jack/status/23", "text/html", "200", "D", "1"],
];
const bundle = { rows, nets: ["x", "x", "x"], sources: ["wayback", "arquivo", "ghostarchive"], meta: { id: "jack", net: "x" } };

check("save returns true", WS_STATE.saveRows(bundle.rows, bundle.nets, bundle.sources, bundle.meta), true);
const loaded = WS_STATE.loadRows();
check("round-trip rows", loaded.rows, rows);
check("round-trip sources", loaded.sources, ["wayback", "arquivo", "ghostarchive"]);
check("round-trip meta", loaded.meta, { id: "jack", net: "x" });

// 5000-row cap.
const big = Array.from({ length: 6000 }, (_, i) => ["u" + i, "20210101000000", "https://example.com/" + i, "text/html", "200", "A", "1"]);
WS_STATE.saveRows(big, [], [], {});
check("cap at 5000 rows", WS_STATE.loadRows().rows.length, 5000);

// Corrupt entry reads as null, missing entry reads as null.
storage.setItem(WS_STATE.KEY, "{not json");
check("corrupt entry is null", WS_STATE.loadRows(), null);
WS_STATE.clearRows();
check("cleared entry is null", WS_STATE.loadRows(), null);

// Per-source filter.
check("filter all = untouched", WS_STATE.filterBySource(bundle, "all"), bundle);
check("filter missing = untouched", WS_STATE.filterBySource(bundle, undefined), bundle);
check("filter unknown = untouched", WS_STATE.filterBySource(bundle, "nope"), bundle);
const arq = WS_STATE.filterBySource(bundle, "arquivo");
check("filter arquivo rows", arq.rows, [rows[1]]);
check("filter arquivo nets aligned", arq.nets, ["x"]);
check("filter arquivo sources aligned", arq.sources, ["arquivo"]);
const gh = WS_STATE.filterBySource(bundle, "ghostarchive");
check("filter ghostarchive rows", gh.rows, [rows[2]]);
const none = WS_STATE.filterBySource(bundle, "commoncrawl");
check("filter with no matches is empty", none.rows, []);
check("filter keeps meta", none.meta, { id: "jack", net: "x" });
check("filter null bundle is null", WS_STATE.filterBySource(null, "arquivo"), null);

console.log(`\nAll ${passed} state checks passed.`);
