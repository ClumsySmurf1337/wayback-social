/* Sev3 web UI helpers: cloud-pack upload flow, replay-text
 * coords/charge lines, seats copy. Run: node web/sev3-ui.test.js */
"use strict";
const assert = require("node:assert");
const cloud = require("./cloud-pack.js");
const replay = require("./replay-text-ui.js");
const seats = require("./seats-ui.js");

let passed = 0;
function check(name, fn) {
  return Promise.resolve().then(fn).then(() => {
    passed++; console.log("ok - " + name);
  });
}

(async () => {
  await check("coordsFromHref parses snapshot links only", () => {
    assert.deepStrictEqual(
      replay.coordsFromHref("/api/snapshot?s=1&ts=20060321205014&u=https%3A%2F%2Fx.com%2Fjack%2Fstatus%2F20"),
      { s: "1", ts: "20060321205014", u: "https://x.com/jack/status/20", x: "" });
    assert.strictEqual(replay.coordsFromHref("https://x.com/jack"), null);
    assert.strictEqual(replay.coordsFromHref("/api/snapshot?s=9&u=x"), null);
  });

  await check("chargeLine states included/credit/no-charge honestly", () => {
    assert.match(replay.chargeLine({ recovered: true, charge: "included",
      fetched_in_run: 1, included: 2, debited: 0 }), /included.*1 of 2/);
    assert.match(replay.chargeLine({ recovered: true, charge: "credit",
      debited: 1, balance: 499 }), /1 credit spent, balance 499/);
    assert.match(replay.chargeLine({ recovered: false,
      note: "No post text — no charge." }), /no charge/);
  });

  await check("cloud upload: declare then PUT with hash headers", async () => {
    const calls = [];
    const fetchFn = async (url, opts) => {
      calls.push({ url, opts });
      if (opts.method === "POST") {
        return { ok: true, status: 200, json: async () =>
          ({ upload_url: "/api/packs-upload", retention_days: 365 }) };
      }
      return { ok: true, status: 200, json: async () =>
        ({ ok: true, retention_days: 365, quota: { used: 3, quota: 100 } }) };
    };
    const blob = new Blob(["zip-bytes"], { type: "application/zip" });
    const res = await cloud.uploadPack(
      { blob, filename: "evidence.zip" },
      { fetch: fetchFn, getToken: async () => "tok",
        hashBlob: async () => ({ buf: new ArrayBuffer(9), hex: "a".repeat(64) }) });
    assert.strictEqual(res.ok, true);
    assert.match(res.message, /Saved to your cloud packs.*12 months.*3 of 100/);
    assert.strictEqual(calls.length, 2);
    assert.strictEqual(calls[0].opts.headers.Authorization, "Bearer tok");
    assert.strictEqual(JSON.parse(calls[0].opts.body).sha256, "a".repeat(64));
    assert.strictEqual(calls[1].opts.method, "PUT");
    assert.strictEqual(calls[1].opts.headers["x-pack-sha256"], "a".repeat(64));
    assert.strictEqual(calls[1].opts.headers["x-pack-size"], String(blob.size));
  });

  await check("cloud upload: quota error + oversize + signed-out", async () => {
    const blob = new Blob(["x"], { type: "application/zip" });
    const quota = await cloud.uploadPack({ blob, filename: "e.zip" }, {
      fetch: async () => ({ ok: false, status: 403, json: async () =>
        ({ error: "monthly pack upload quota used up (100/100 for studio)" }) }),
      getToken: async () => "tok",
      hashBlob: async () => ({ buf: new ArrayBuffer(1), hex: "b".repeat(64) }),
    });
    assert.strictEqual(quota.ok, false);
    assert.match(quota.error, /quota used up/);

    const big = { size: cloud.MAX_PACK_BYTES + 1 };
    const over = await cloud.uploadPack({ blob: big, filename: "e.zip" },
      { fetch: async () => { throw new Error("must not fetch"); } });
    assert.match(over.error, /10 MB cloud limit/);

    const anon = await cloud.uploadPack({ blob, filename: "e.zip" }, {
      fetch: async () => { throw new Error("must not fetch"); },
      getToken: async () => null, licenceKey: () => "",
      hashBlob: async () => ({ buf: new ArrayBuffer(1), hex: "c".repeat(64) }),
    });
    assert.match(anon.error, /Sign in first/);
  });

  await check("quota note discloses quota + 10MB + retention", () => {
    const note = cloud.quotaNote();
    assert.match(note, /Studio 100/);
    assert.match(note, /10 MB/);
    assert.match(note, /12 months/);
  });

  await check("seats copy: pool, member, pending", () => {
    assert.match(seats.poolLine({ used: 2, included: 5 }), /2 of 5/);
    assert.match(seats.seatLine({ email: "a@b.co", status: "pending" }),
      /not signed in yet/);
    assert.match(seats.memberLine({ owner_email: "o@b.co" }), /o@b\.co/);
  });

  console.log(passed + " passed");
})().catch((e) => { console.error(e); process.exit(1); });
