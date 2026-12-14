/* Segment-exact handle matching + validation (P0 network audit).
 * Prefix indexes bleed: pattern instagram.com/jack/* can return
 * jackfoo rows from some sources, linkedin posts/jack* returns
 * jack-smith, {id}.tumblr.com returns jackfoo.tumblr.com.
 * A row belongs to a handle only when the handle's URL segment
 * (or subdomain label) equals it exactly, case-insensitive.
 * Bluesky bare handle = <handle>.bsky.social. */
(function () {
  "use strict";
  function clean(id) { return String(id || "").trim().replace(/^@/, ""); }
  function validateHandle(net, id) {
    var h = clean(id);
    if (!h) return "Enter a handle to search.";
    if (h.length > 64) return "That handle is too long — check it and try again.";
    // Injection: no path/query/wildcard/encoding tricks into patterns.
    if (/[\s\/\\?#%*:;'"<>\[\]{}()!$,&+=|~`^]/.test(h) || h.indexOf("..") >= 0)
      return "Handles can't contain spaces, slashes, wildcards or symbols — enter just the username (no URL).";
    if (!/^[A-Za-z0-9][A-Za-z0-9._@-]*$/.test(h) || /[._@-]$/.test(h))
      return "That doesn't look like a handle — enter just the username (letters, numbers, dots, underscores, hyphens).";
    var ats = h.split("@").length - 1;
    if (ats > 1) return "That doesn't look like a handle — one @ at most (user@instance).";
    if (ats === 1 && net !== "mastodon")
      return "Enter just the username for this network (no @instance).";
    if (net === "mastodon" && ats === 1 &&
        !/^[^@]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(h))
      return "Mastodon handles are user or user@instance.example.";
    return "";
  }
  // Effective archive id per network.
  function archiveId(net, id) {
    var h = clean(id);
    if (net === "bluesky" && h && h.indexOf(".") < 0) return h + ".bsky.social";
    if (net === "mastodon" && h.indexOf("@") > 0) return h.split("@")[0];
    return h;
  }
  function segs(url) {
    try {
      var u = new URL(/^https?:\/\//i.test(url) ? url : "https://" + url);
      return { host: u.hostname.toLowerCase().replace(/^(www\.|m\.|mobile\.|old\.)/, ""),
        parts: u.pathname.split("/").filter(Boolean).map(function (s) {
          try { return decodeURIComponent(s); } catch (e) { return s; }
        }) };
    } catch (e) { return null; }
  }
  function eq(a, b) { return String(a || "").toLowerCase() === String(b || "").toLowerCase(); }
  function rowMatchesHandle(net, id, url) {
    var h = archiveId(net, id), bare = clean(id);
    var p = segs(String(url || ""));
    if (!p || !h) return false;
    var parts = p.parts.map(function (s) { return s.replace(/^@/, ""); });
    switch (net) {
      case "x": return /(^|\.)(twitter\.com|x\.com)$/.test(p.host) && eq(parts[0], h);
      case "instagram": case "facebook": case "pinterest": case "twitch":
        return eq(parts[0], h);
      case "tiktok": case "threads": case "mastodon":
        return eq(parts[0], h);
      case "youtube":
        return eq(parts[0], h) ||
          ((parts[0] === "channel" || parts[0] === "c" || parts[0] === "user") && eq(parts[1], h));
      case "reddit":
        return (parts[0] === "user" || parts[0] === "u") && eq(parts[1], h);
      case "linkedin":
        if ((parts[0] === "in" || parts[0] === "company") && eq(parts[1], h)) return true;
        // posts/<slug>_activity-... slug must be exactly the handle
        // before the _activity separator — posts/jack* bleed rejected.
        return parts[0] === "posts" && !!parts[1] &&
          eq(parts[1].split("_activity")[0], h) && parts[1].indexOf("_activity") > 0;
      case "bluesky":
        return parts[0] === "profile" && (eq(parts[1], h) || eq(parts[1], bare));
      case "tumblr":
        return eq(p.host, h + ".tumblr.com") || eq(parts[0], h);
      case "medium":
        return eq(p.host, h + ".medium.com") || eq(parts[0], h);
      default:
        return parts.some(function (s) { return eq(s, h); });
    }
  }
  var api = { validateHandle: validateHandle, archiveId: archiveId,
    rowMatchesHandle: rowMatchesHandle };
  if (typeof window !== "undefined") window.WS_HANDLE = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
