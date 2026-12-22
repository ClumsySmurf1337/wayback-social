/* #153/#154 browser parser copy + UI wiring checks. */
const assert = require("assert"); const fs = require("fs"); const path = require("path");
const K = require("./keyword-query.js");
let p = K.parseKeywordQuery('"exact phrase" -exclude site:x.com language:es');
assert.equal(p.q, '"exact phrase" -exclude'); assert.equal(p.language, "es");
assert.deepEqual(p.sites, ["x.com"]);
assert.ok(K.parseKeywordQuery("x site:192.168.1.1").error);
assert.ok(K.parseKeywordQuery("Москва language:ru").scope.includes("Russian"));
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
for (const id of ["keyword-language","keyword-site","keyword-type","keyword-help"])
  assert.ok(html.includes('id="' + id + '"'), id);
assert.ok(html.includes("at least a year old"));
assert.ok(!/arquivo\.pt/i.test(html.split('id="tab-keyword"')[1].split("</div>")[0]));
const render = fs.readFileSync(path.join(__dirname, "render-rows.js"), "utf8");
assert.ok(render.includes("escRow(snippet)"), "snippet escaped");
assert.ok(render.includes('"commoncrawl"') && render.includes("snippet"), "source tag in r[8] never renders (#83)");
assert.ok(render.includes("keywordScope"), "scope line");
console.log("keyword-query.test.js ok");
