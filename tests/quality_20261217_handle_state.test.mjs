// Track C quality edges 2026-12-17: handle validation/matching + row state.
// Pure logic, no network/secrets. Run:
//   node --test tests/quality_20261217_handle_state.test.mjs
// (quality_-prefixed = track ownership; CI wiring via
//  scripts/quality_20261217_run.py, see docs/quality-2026-12-17-trackC-evaluation.md)
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const H = require("../web/handle-filter.js");
const S = require("../web/state.js");

test("validateHandle: boundaries and injection shapes rejected", () => {
  assert.equal(H.validateHandle("x", "a".repeat(64)), "");
  assert.match(H.validateHandle("x", "a".repeat(65)), /too long/);
  assert.match(H.validateHandle("x", ""), /Enter a handle/);
  assert.match(H.validateHandle("x", "   "), /Enter a handle/);
  assert.match(H.validateHandle("x", "@@jack"), /doesn't look|one @/);
  for (const bad of ["jack/foo", "jack?x=1", "jack#frag", "jack*", "jack%20x",
    "jack..foo", "jack foo", "jack;drop", "jack|pipe", "-jack", "jack-",
    "jack.", ".jack", "jack@instance.example", "jäck"]) {
    assert.notEqual(H.validateHandle("x", bad), "", bad);
  }
  assert.equal(H.validateHandle("x", "@jack_1"), ""); // leading @ stripped
  assert.equal(H.validateHandle("instagram", "jack.smith-2"), "");
});

test("validateHandle: mastodon instance form only where it belongs", () => {
  assert.equal(H.validateHandle("mastodon", "jack@mastodon.social"), "");
  assert.equal(H.validateHandle("mastodon", "jack"), "");
  assert.notEqual(H.validateHandle("mastodon", "jack@localhost"), "");
  assert.notEqual(H.validateHandle("mastodon", "jack@a@b.example"), "");
  assert.notEqual(H.validateHandle("bluesky", "jack@bsky.social"), "");
});

test("archiveId: bluesky bare handle expands, dotted stays, mastodon strips", () => {
  assert.equal(H.archiveId("bluesky", "jack"), "jack.bsky.social");
  assert.equal(H.archiveId("bluesky", "jack.example.com"), "jack.example.com");
  assert.equal(H.archiveId("mastodon", "jack@mastodon.social"), "jack");
  assert.equal(H.archiveId("x", "@jack"), "jack");
  assert.equal(H.archiveId("x", ""), "");
});

test("rowMatchesHandle: prefix bleed rejected on every segment network", () => {
  const bleed = [
    ["x", "https://x.com/jackfoo/status/1"],
    ["x", "https://twitter.com/jack-dorsey/status/1"],
    ["instagram", "https://instagram.com/jackfoo/p/1"],
    ["facebook", "https://facebook.com/jackfoo/posts/1"],
    ["tiktok", "https://tiktok.com/@jackfoo/video/1"],
    ["threads", "https://threads.net/@jackfoo/post/1"],
    ["reddit", "https://reddit.com/user/jackfoo/comments/1"],
    ["youtube", "https://youtube.com/@jackfoo/videos"],
    ["linkedin", "https://linkedin.com/in/jack-smith"],
    ["tumblr", "https://jackfoo.tumblr.com/post/1"],
    ["medium", "https://jackfoo.medium.com/story"],
    ["bluesky", "https://bsky.app/profile/jackfoo.bsky.social/post/1"],
  ];
  for (const [net, url] of bleed) {
    assert.equal(H.rowMatchesHandle(net, "jack", url), false, `${net} ${url}`);
  }
});

test("rowMatchesHandle: exact match is case-insensitive, @ optional", () => {
  assert.equal(H.rowMatchesHandle("x", "Jack", "https://x.com/JACK/status/1"), true);
  assert.equal(H.rowMatchesHandle("tiktok", "jack", "https://tiktok.com/@jack/video/1"), true);
  assert.equal(H.rowMatchesHandle("reddit", "jack", "https://old.reddit.com/u/jack"), true);
  assert.equal(H.rowMatchesHandle("youtube", "jack", "https://youtube.com/channel/jack"), true);
  assert.equal(H.rowMatchesHandle("youtube", "jack", "https://youtube.com/c/jack"), true);
  assert.equal(H.rowMatchesHandle("linkedin", "jack",
    "https://linkedin.com/posts/jack_activity-123"), true);
  assert.equal(H.rowMatchesHandle("linkedin", "jack",
    "https://linkedin.com/posts/jack"), false); // no _activity separator
  assert.equal(H.rowMatchesHandle("bluesky", "jack",
    "https://bsky.app/profile/jack/post/1"), true); // bare form also matches
  assert.equal(H.rowMatchesHandle("medium", "jack", "https://jack.medium.com/story"), true);
});

test("rowMatchesHandle: host spoofs and junk URLs never match x", () => {
  assert.equal(H.rowMatchesHandle("x", "jack", "https://x.com.evil.com/jack/status/1"), false);
  assert.equal(H.rowMatchesHandle("x", "jack", "https://notx.com/jack/status/1"), false);
  assert.equal(H.rowMatchesHandle("x", "jack", "not a url"), false);
  assert.equal(H.rowMatchesHandle("x", "", "https://x.com/jack/status/1"), false);
  assert.equal(H.rowMatchesHandle("x", "jack", ""), false);
  assert.equal(H.rowMatchesHandle("x", "jack", null), false);
});

test("filterBySource: missing sources default wayback, alignment kept", () => {
  const bundle = {
    rows: [["r1"], ["r2"], ["r3"]],
    nets: ["x"], // shorter than rows on purpose
    sources: [undefined, "arquivo", "ghostarchive"],
    meta: { id: "jack" },
  };
  const wb = S.filterBySource(bundle, "wayback");
  assert.deepEqual(wb.rows, [["r1"]]);
  assert.deepEqual(wb.sources, ["wayback"]);
  const arq = S.filterBySource(bundle, "arquivo");
  assert.deepEqual(arq.rows, [["r2"]]);
  assert.deepEqual(arq.nets, [null]); // missing net slot = null, not undefined hole
  assert.deepEqual(arq.meta, { id: "jack" });
  // unknown/all/missing source fails OPEN (show all), never hides everything
  for (const src of ["all", "nope", "", undefined, null]) {
    assert.equal(S.filterBySource(bundle, src), bundle, String(src));
  }
  assert.equal(S.filterBySource(null, "arquivo"), null);
  assert.deepEqual(S.filterBySource({ rows: [] }, "arquivo").rows, []);
  // input bundle not mutated
  assert.equal(bundle.rows.length, 3);
});
