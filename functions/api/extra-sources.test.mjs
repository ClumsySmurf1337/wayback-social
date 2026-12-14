import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTimemap } from "./memgator.js";
import { bskyRows, mastodonRows } from "./live-posts.js";
import { TOTAL_BUDGET_MS } from "./cdx.js";

test("memgator timemap -> deduped sorted CDX rows, range filtered", () => {
  const data = { mementos: { list: [
    { uri: "https://archive.md/20081103142857/http://twitter.com/jack/status/20", datetime: "2008-11-03T14:28:57Z" },
    { uri: "https://archive.md/20081103142857/http://twitter.com/jack/status/20", datetime: "2008-11-03T14:28:57Z" },
    { uri: "https://web.archive.org/web/20200101000000/https://twitter.com/jack/status/20", datetime: "2020-01-01T00:00:00Z" },
  ] } };
  const rows = parseTimemap(data, "https://twitter.com/jack/status/20", "", "");
  assert.equal(rows.length, 2);
  assert.equal(rows[0][1], "20081103142857");
  assert.match(rows[0][7], /archive\.md/);
  assert.equal(parseTimemap(data, "u", "20190101", "").length, 1);
  assert.deepEqual(parseTimemap(null, "u", "", ""), []);
});
test("live rows bluesky + mastodon", () => {
  const b = bskyRows({ feed: [{ post: {
    uri: "at://did:plc:x/app.bsky.feed.post/abc123",
    record: { createdAt: "2026-12-01T10:00:00Z" } } }] }, "bsky.app");
  assert.equal(b[0][2], "https://bsky.app/profile/bsky.app/post/abc123");
  assert.equal(b[0][1], "20261201100000");
  const m = mastodonRows([{ url: "https://mastodon.social/@Mastodon/1",
    created_at: "2026-12-10T13:56:30.173Z" }, {}]);
  assert.equal(m.length, 1);
  assert.equal(m[0][1], "20261210135630");
});
test("cdx total budget bounded (no 120s x3 dead end)", () => {
  assert.ok(TOTAL_BUDGET_MS <= 60_000);
});
