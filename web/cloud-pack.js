/* Save evidence pack to cloud (audit 2026-12-15 §2.2) — the web
 * caller for /api/packs-upload that subscriptions sell
 * ("cloud-saved packs"). Flow: hash the ZIP blob, POST declare
 * {size, sha256, name} with the session token (or licence key),
 * then PUT the bytes with x-pack-sha256/x-pack-size. Quota and
 * retention come back from the server and are shown honestly;
 * errors (quota used up, 10 MB cap, storage down) surface as
 * messages, never a silent local-only save.
 *
 * UI: injects a "Save pack to cloud" button next to each
 * evidence-pack button. Clicking it flags the destination and
 * triggers the normal evidence build, so the report allowance
 * is counted exactly once whether the pack downloads or saves
 * to cloud (evidence-pack.js reads the flag). If the upload
 * fails, evidence-pack.js downloads locally instead and says so.
 * Browser + Node (pure helpers exported for cloud-pack.test.js).
 */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory();
  } else {
    root.WS_CLOUD_PACK = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var MAX_PACK_BYTES = 10 * 1024 * 1024;

  function quotaNote() {
    return "Cloud packs: monthly upload quota by plan " +
      "(Free 5 · Starter 20 · Pro 50 · Studio 100), 10 MB max per pack, " +
      "kept 12 months on paid plans (30 days free). " +
      "Saved packs list on your Dashboard.";
  }
  function uploadError(status, data) {
    data = data || {};
    if (data.error) return data.error;
    if (status === 401) return "Sign in first — cloud packs save to your account.";
    if (status === 403) return "Cloud pack upload is not available on this plan.";
    if (status === 413) return "That pack is over the 10 MB cloud limit.";
    return "Cloud upload failed (HTTP " + status + ").";
  }
  function successLine(data) {
    data = data || {};
    var q = data.quota || {};
    var bits = ["Saved to your cloud packs."];
    if (data.retention_days) {
      bits.push("Kept for " + (data.retention_days >= 365
        ? "12 months" : data.retention_days + " days") + ".");
    }
    if (q.unlimited) bits.push("Admin access — uploads not capped.");
    else if (q.quota != null) bits.push("Uploads this month: " + q.used + " of " + q.quota + ".");
    bits.push("Find it under Cloud evidence packs on your Dashboard.");
    return bits.join(" ");
  }

  async function sha256HexOfBlob(blob) {
    var buf = await blob.arrayBuffer();
    var digest = await crypto.subtle.digest("SHA-256", buf);
    return {
      buf: buf,
      hex: Array.from(new Uint8Array(digest)).map(function (b) {
        return ("0" + b.toString(16)).slice(-2);
      }).join(""),
    };
  }

  /* deps (tests): fetch, getToken, licenceKey, hashBlob.
   * Returns {ok, data} or {ok:false, error}. */
  async function uploadPack(pack, deps) {
    deps = deps || {};
    var fetchFn = deps.fetch || (typeof fetch !== "undefined" ? fetch : null);
    if (!fetchFn) return { ok: false, error: "Upload is unavailable in this browser." };
    if (!pack || !pack.blob) return { ok: false, error: "No pack to upload — build one first." };
    if (pack.blob.size > MAX_PACK_BYTES) {
      return { ok: false, error: "That pack is " +
        (pack.blob.size / (1024 * 1024)).toFixed(1) +
        " MB — over the 10 MB cloud limit. It can still download locally." };
    }
    var hashed;
    try {
      hashed = deps.hashBlob ? await deps.hashBlob(pack.blob)
        : await sha256HexOfBlob(pack.blob);
    } catch (e) {
      return { ok: false, error: "SHA-256 is unavailable in this browser context — the pack cannot be verified for upload." };
    }
    var token = null, key = "";
    try { token = deps.getToken ? await deps.getToken() : null; } catch (e) {}
    try { key = deps.licenceKey ? deps.licenceKey() : ""; } catch (e) {}
    if (!token && !key) {
      return { ok: false, error: "Sign in first — cloud packs save to your account (or store your licence key on this device)." };
    }
    var authHeaders = token ? { Authorization: "Bearer " + token } : {};
    var declareBody = { size: pack.blob.size, sha256: hashed.hex,
      name: pack.filename || "evidence-pack.zip" };
    if (!token && key) declareBody.key = key;
    var res, data;
    try {
      res = await fetchFn("/api/packs-upload", {
        method: "POST",
        headers: Object.assign({ "content-type": "application/json" }, authHeaders),
        body: JSON.stringify(declareBody),
      });
      data = await res.json().catch(function () { return {}; });
    } catch (e) {
      return { ok: false, error: "Could not reach the server to save the pack — network error." };
    }
    if (!res.ok) return { ok: false, error: uploadError(res.status, data), data: data };
    var putHeaders = Object.assign({
      "Content-Type": "application/zip",
      "x-pack-sha256": hashed.hex,
      "x-pack-size": String(pack.blob.size),
    }, authHeaders);
    if (!token && key) putHeaders["x-licence-key"] = key;
    try {
      res = await fetchFn(data.upload_url || "/api/packs-upload", {
        method: "PUT", headers: putHeaders, body: hashed.buf,
      });
      data = await res.json().catch(function () { return {}; });
    } catch (e) {
      return { ok: false, error: "Upload interrupted — network error. The pack was not saved to cloud." };
    }
    if (!res.ok) return { ok: false, error: uploadError(res.status, data), data: data };
    return { ok: true, data: data, message: successLine(data) };
  }

  function browserDeps() {
    return {
      getToken: function () {
        var A = typeof window !== "undefined" && window.WS_AUTH;
        return A && A.getSessionToken ? A.getSessionToken() : Promise.resolve(null);
      },
      licenceKey: function () {
        try { return localStorage.getItem("ws_licence") || ""; } catch (e) { return ""; }
      },
    };
  }

  function injectButtons() {
    if (typeof document === "undefined") return;
    document.querySelectorAll(".evidence-pack-btn").forEach(function (btn) {
      if (btn.dataset && btn.dataset.cloudPackWired) return;
      if (btn.dataset) btn.dataset.cloudPackWired = "1";
      var cloud = document.createElement("button");
      cloud.type = "button";
      cloud.className = "btn btn-outline-secondary btn2 cloud-pack-btn";
      cloud.textContent = "Save pack to cloud";
      cloud.title = quotaNote();
      cloud.addEventListener("click", function () {
        // One build, counted once: flag destination, run the
        // normal evidence flow (evidence-pack.js consumes it).
        window.__WS_PACK_DESTINATION = "cloud";
        btn.click();
      });
      btn.parentNode.insertBefore(cloud, btn.nextSibling);
      var note = document.createElement("span");
      note.className = "muted cloud-pack-note";
      note.textContent = " " + quotaNote();
      cloud.parentNode.insertBefore(note, cloud.nextSibling);
    });
  }
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", injectButtons);
    } else injectButtons();
  }

  return { uploadPack: uploadPack, browserDeps: browserDeps,
    quotaNote: quotaNote, uploadError: uploadError,
    successLine: successLine, MAX_PACK_BYTES: MAX_PACK_BYTES,
    injectButtons: injectButtons };
});
