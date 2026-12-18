/* Fetch post text (audit 2026-12-15 §2.1) — per-row and bulk
 * "Fetch text" on search results, wired to POST /api/replay-text.
 * The server meters: included fetch_text cap per search run,
 * then 1 credit per recovered text, no text = no charge. This
 * module only sends the row's snapshot coordinates + a run id
 * (new id when the result set changes) and shows what came back
 * with the charge line the server reported. Recovered text is
 * kept in window.WS_REPLAY_TEXT so an evidence pack built after
 * fetching includes it.
 * Browser + Node (pure helpers exported for replay-text-ui.test.js).
 */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory();
  } else {
    root.WS_REPLAY_UI = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* Snapshot link href -> {s, ts, u, x} or null. */
  function coordsFromHref(href) {
    try {
      var url = new URL(href, "https://archivecheck.invalid");
      if (!/\/api\/snapshot$/.test(url.pathname)) return null;
      var s = url.searchParams.get("s") || "";
      if (!/^[1-5]$/.test(s)) return null;
      return { s: s, ts: url.searchParams.get("ts") || "",
        u: url.searchParams.get("u") || "",
        x: url.searchParams.get("x") || "" };
    } catch (e) { return null; }
  }

  function chargeLine(data) {
    data = data || {};
    if (!data.recovered) return data.note || data.error || "No text recovered — no charge.";
    if (data.charge === "admin") return "Recovered — admin access, no charge.";
    if (data.debited > 0) {
      return "Recovered — 1 credit spent" +
        (data.balance != null ? ", balance " + data.balance : "") + ".";
    }
    return "Recovered — included in this search (" +
      data.fetched_in_run + " of " + data.included + " included text fetches used).";
  }

  function newRunId() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    return "run-" + Date.now() + "-" + Math.random().toString(36).slice(2);
  }

  /* deps: fetch, headers() -> Promise<object>. */
  async function fetchText(coords, runId, deps) {
    deps = deps || {};
    var fetchFn = deps.fetch || (typeof fetch !== "undefined" ? fetch : null);
    var headers = { "content-type": "application/json" };
    if (deps.headers) {
      var extra = await deps.headers();
      for (var k in extra) headers[k] = extra[k];
    }
    var res = await fetchFn("/api/replay-text", {
      method: "POST", headers: headers,
      body: JSON.stringify({ s: coords.s, ts: coords.ts, u: coords.u,
        x: coords.x, run_id: runId }),
    });
    var data = await res.json().catch(function () { return {}; });
    data._status = res.status;
    return data;
  }

  if (typeof document === "undefined") {
    return { coordsFromHref: coordsFromHref, chargeLine: chargeLine,
      fetchText: fetchText, newRunId: newRunId };
  }

  var runId = newRunId();
  var lastSignature = "";
  window.WS_REPLAY_TEXT = window.WS_REPLAY_TEXT || {};

  function credentialHeaders() {
    var A = window.WS_API_AUTH;
    return A && A.credentialHeaders ? A.credentialHeaders()
      : Promise.resolve({});
  }
  function statusEl() {
    var el = document.getElementById("replay-text-status");
    if (!el) {
      el = document.createElement("p");
      el.id = "replay-text-status";
      el.className = "muted";
      el.setAttribute("aria-live", "polite");
      var actions = document.getElementById("actions");
      if (actions && actions.parentNode) {
        actions.parentNode.insertBefore(el, actions.nextSibling);
      }
    }
    return el;
  }
  function say(text) { var el = statusEl(); if (el) el.textContent = text; }

  function showTextRow(tr, text) {
    var next = tr.nextSibling;
    if (next && next.className === "replay-text-row") {
      next.firstChild.textContent = text;
      return;
    }
    var row = document.createElement("tr");
    row.className = "replay-text-row";
    var td = document.createElement("td");
    td.colSpan = 5;
    td.textContent = text;
    row.appendChild(td);
    tr.parentNode.insertBefore(row, tr.nextSibling);
  }

  async function fetchForRow(tr, btn) {
    var link = tr.querySelector('a[href*="/api/snapshot"]');
    var coords = link && coordsFromHref(link.getAttribute("href"));
    if (!coords) { say("That row has no snapshot to fetch text from."); return null; }
    btn.disabled = true;
    var old = btn.textContent;
    btn.textContent = "Fetching…";
    try {
      var data = await fetchText(coords, runId, { headers: credentialHeaders });
      say(chargeLine(data));
      if (data.recovered && data.text) {
        showTextRow(tr, data.text);
        if (coords.u) {
          window.WS_REPLAY_TEXT[coords.u + "|" + coords.ts] = data.text;
          window.WS_REPLAY_TEXT[coords.u] = data.text;
        }
        btn.textContent = "Text fetched ✓";
        return data;
      }
      btn.textContent = old;
      btn.disabled = false;
      return data;
    } catch (e) {
      say("Text fetch failed — network error. No charge.");
      btn.textContent = old;
      btn.disabled = false;
      return null;
    }
  }

  function wireRows() {
    var tbody = document.querySelector("#results tbody");
    if (!tbody) return;
    var rows = tbody.querySelectorAll("tr:not(.replay-text-row)");
    // New result set = new search run = included cap resets.
    var signature = Array.from(rows).map(function (tr) {
      var a = tr.querySelector('a[href*="/api/snapshot"]');
      return a ? a.getAttribute("href") : "";
    }).join("|");
    if (signature && signature !== lastSignature) {
      lastSignature = signature;
      runId = newRunId();
    }
    rows.forEach(function (tr) {
      if (tr.dataset && tr.dataset.replayWired) return;
      var link = tr.querySelector('a[href*="/api/snapshot"]');
      if (!link || !coordsFromHref(link.getAttribute("href"))) return;
      if (tr.dataset) tr.dataset.replayWired = "1";
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-outline-secondary btn2 replay-text-btn";
      btn.textContent = "Fetch text";
      btn.title = "Recover this post's text from the capture. " +
        "Included per search by plan (Free 2 · Starter 100 · Pro 1,000 · Studio 10,000); " +
        "past that, 1 credit per recovered text. No text, no charge.";
      btn.addEventListener("click", function () { fetchForRow(tr, btn); });
      link.parentNode.appendChild(document.createTextNode(" "));
      link.parentNode.appendChild(btn);
    });
    wireBulk();
  }

  function wireBulk() {
    var actions = document.getElementById("actions");
    if (!actions || document.getElementById("replay-text-bulk")) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "replay-text-bulk";
    btn.className = "btn btn-outline-secondary btn2";
    btn.textContent = "Fetch text for shown results";
    btn.title = "Recover text for the shown captures, one at a time. " +
      "Included cap per search first, then 1 credit per recovered text; " +
      "stops when credits run out. No text, no charge.";
    btn.addEventListener("click", async function () {
      var pending = Array.from(
        document.querySelectorAll("#results tbody tr:not(.replay-text-row) .replay-text-btn:not([disabled])"));
      if (!pending.length) { say("No unfetched results shown."); return; }
      btn.disabled = true;
      var recovered = 0, debited = 0, stopped = "";
      // Bounded per click so one press can't burn a whole
      // balance or hammer the index; press again to continue.
      var batch = pending.slice(0, 50);
      for (var i = 0; i < batch.length; i++) {
        var tr = batch[i].closest("tr");
        var data = await fetchForRow(tr, batch[i]);
        if (data && data.recovered) { recovered++; debited += data.debited || 0; }
        if (data && data._status === 402) { stopped = data.error || ""; break; }
        say("Fetching text… " + (i + 1) + " of " + batch.length +
          " checked, " + recovered + " recovered.");
      }
      btn.disabled = false;
      say("Text fetch: " + recovered + " recovered" +
        (debited ? ", " + debited + " credit(s) spent" : ", no credits spent") +
        (pending.length > batch.length
          ? ". " + (pending.length - batch.length) + " more shown — press again to continue." : ".") +
        (stopped ? " " + stopped : ""));
    });
    actions.appendChild(document.createTextNode(" "));
    actions.appendChild(btn);
  }

  var observer = new MutationObserver(function () { wireRows(); });
  function init() {
    var tbody = document.querySelector("#results tbody");
    if (tbody) observer.observe(tbody, { childList: true });
    wireRows();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else init();

  return { coordsFromHref: coordsFromHref, chargeLine: chargeLine,
    fetchText: fetchText, newRunId: newRunId, wireRows: wireRows };
});
