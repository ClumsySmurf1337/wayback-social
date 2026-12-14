const assert=require("assert"); const H=require("./handle-filter.js");
// prefix bleed wrong-person
assert.strictEqual(H.rowMatchesHandle("instagram","jack","https://instagram.com/jackfoo/p/1"),false);
assert.strictEqual(H.rowMatchesHandle("instagram","jack","https://www.instagram.com/jack/p/1"),true);
assert.strictEqual(H.rowMatchesHandle("x","jack","https://twitter.com/jackdorsey/status/1"),false);
assert.strictEqual(H.rowMatchesHandle("linkedin","jack","https://linkedin.com/posts/jack-smith_activity-1"),false);
assert.strictEqual(H.rowMatchesHandle("tumblr","jack","https://jackfoo.tumblr.com/post/1"),false);
assert.strictEqual(H.rowMatchesHandle("tumblr","jack","https://jack.tumblr.com/post/1"),true);
assert.strictEqual(H.rowMatchesHandle("bluesky","jack","https://bsky.app/profile/jack.bsky.social/post/1"),true);
assert.strictEqual(H.archiveId("bluesky","jack"),"jack.bsky.social");
// injection validation
for(const bad of ["jack/*","jack?x=1","../jack","*","jack smith","jack%2fstatus","a..b","jack#x"])
  assert.ok(H.validateHandle("x",bad),bad);
assert.strictEqual(H.validateHandle("x","jack_1"),"");
assert.strictEqual(H.validateHandle("mastodon","jack@mastodon.social"),"");
console.log("handle-filter ok");
