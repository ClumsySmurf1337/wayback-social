// Extra merged sources: MemGator TimeMap (exact post URL, fans out
// to ~10 archives) + live Bluesky/Mastodon posts. Proxy-only
// (/api/memgator, /api/live-posts), fail-fast, CDX-array rows.
(function () {
  "use strict";
  function proxyUrl(path, params) {
    var u = new URL(path, location.href);
    for (var k in params) if (params[k]) u.searchParams.set(k, params[k]);
    if (window.WS_TURNSTILE) {
      var t = window.WS_TURNSTILE.currentToken();
      if (t) { u.searchParams.set("cf-turnstile-response", t.token);
        if (t.idem) u.searchParams.set("cf-turnstile-idem", t.idem); }
    }
    return u;
  }
  async function fetchRows(path, params, signal, source) {
    var opts = signal ? { signal: signal } : {};
    if (window.WS_API_AUTH) {
      opts.headers = await window.WS_API_AUTH.credentialHeaders(
        window.WS_API_AUTH.broadHeaders(params.broad));
    }
    var res = await fetch(proxyUrl(path, params).toString(), opts);
    if (!res.ok) {
      var body = null; try { body = await res.json(); } catch (e) {}
      if (window.WS_API_AUTH) {
        var perr = window.WS_API_AUTH.proxyError(res.status, body, "The index");
        if (perr.gate || perr.rateLimited || perr.suspended) throw perr;
      }
      throw new Error("Part of the index didn't answer — try again.");
    }
    var data = await res.json();
    var rows = (Array.isArray(data) ? data.slice(1) : [])
      .filter(function (r) { return Array.isArray(r) && r.length >= 7; });
    if (window.WS_API_AUTH) window.WS_API_AUTH.noteLocked(res, rows);
    return rows;
  }
  function timed(promiseFn, signal, ms) {
    return (async function () {
      var ctrl = new AbortController(), timedOut = false;
      var timer = setTimeout(function () { timedOut = true; ctrl.abort(); }, ms);
      var onAbort = function () { ctrl.abort(); };
      if (signal) {
        if (signal.aborted) ctrl.abort();
        else signal.addEventListener("abort", onAbort, { once: true });
      }
      try { return await promiseFn(ctrl.signal); }
      catch (e) {
        if (timedOut && e && e.name === "AbortError") {
          var err = new Error("Index fetch timed out");
          err.name = "TimeoutError"; throw err;
        }
        throw e;
      } finally {
        clearTimeout(timer);
        if (signal) signal.removeEventListener("abort", onAbort);
      }
    })();
  }
  function steps(ctx) {
    var out = [];
    if (ctx.urlPattern) {
      out.push({ label: "All archives — this post", run: async function (signal) {
        var rows = await timed(function (s) {
          return fetchRows("/api/memgator",
            { url: ctx.urlPattern, limit: ctx.limit, from: ctx.from, to: ctx.to }, s);
        }, signal, 25_000);
        return rows.filter(function (r) { return ctx.addRow(r, "memgator"); });
      }});
    }
    if (!ctx.urlPattern && ["bluesky","mastodon","reddit","tumblr","medium","pinterest","youtube"].includes(ctx.net)) {
      out.push({ label: "Live posts — " + ctx.net, run: async function (signal) {
        var rows = await timed(function (s) {
          return fetchRows("/api/live-posts",
            { network: ctx.net, handle: ctx.id, limit: ctx.limit,
              from: ctx.from, to: ctx.to }, s);
        }, signal, 20_000);
        // Client belt (#116): dated live rows outside from/to drop
        // even if a proxy ignored the range.
        return rows.filter(function (r) {
          var d = String(r[1] || "").slice(0, 8);
          if (/^\d{8}$/.test(d) &&
              ((ctx.from && d < ctx.from) || (ctx.to && d > ctx.to))) return false;
          return ctx.addRow(r, "live");
        });
      }});
    }
    return out;
  }

  // Own-domain snapshot viewer: never link/name an upstream archive.
  function ownSnapshot(code, ts, orig, extra) {
    var origin = (typeof location !== "undefined" && /^https?:$/.test(location.protocol))
      ? location.origin : "https://deletedproof.northforgelabs.dev";
    var q = "?s=" + code + "&ts=" + encodeURIComponent(ts || "") +
      "&u=" + encodeURIComponent(orig || "");
    if (extra) q += "&x=" + encodeURIComponent(extra);
    return origin + "/api/snapshot" + q;
  }
  function archiveLink(source, ts, orig, extra) {
    if (source === "memgator" && extra) return ownSnapshot("5", ts, orig, extra);
    if (source === "live") return orig;
    return ownSnapshot("1", ts, orig);
  }
  var api = { steps: steps, archiveLink: archiveLink, fetchRows: fetchRows };
  if (typeof window !== "undefined") window.WS_EXTRA_SOURCES = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
