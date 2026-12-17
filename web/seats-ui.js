/* Studio seats dashboard UI (audit 2026-12-15 §2.3) — invite by
 * email, list seats, revoke. Wired to /api/seats; the server is
 * the authority (owner must hold Studio, 5 seats incl. owner).
 * Honest states: signed out, not Studio, member of someone
 * else's pool, invite saved but email not sent.
 * Browser + Node (pure helpers exported for seats-ui.test.js).
 */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory();
  } else {
    root.WS_SEATS_UI = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function poolLine(owner) {
    if (!owner) return "";
    return "Studio seats: " + owner.used + " of " + owner.included +
      " in use (you hold the first). Invite up to " +
      (owner.included - 1) + " people by email — they sign in " +
      "with that email and Studio applies automatically. No key to share.";
  }
  function seatLine(seat) {
    return seat.email + " — " +
      (seat.status === "active" ? "active" : "invited, not signed in yet");
  }
  function memberLine(member) {
    if (!member) return "";
    return "You hold a Studio seat" +
      (member.owner_email ? " on " + member.owner_email + "'s plan" : "") +
      " — Studio limits apply while that plan is active.";
  }

  if (typeof document === "undefined") {
    return { poolLine: poolLine, seatLine: seatLine, memberLine: memberLine };
  }

  var box = document.getElementById("seats-box");
  if (!box) return { poolLine: poolLine, seatLine: seatLine, memberLine: memberLine };
  var loadedFor = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }
  async function api(method, body) {
    var token = await window.WS_AUTH.getSessionToken();
    var res = await fetch("/api/seats", {
      method: method,
      headers: Object.assign({ Authorization: "Bearer " + token },
        body ? { "content-type": "application/json" } : {}),
      body: body ? JSON.stringify(body) : undefined,
    });
    var data = await res.json().catch(function () { return {}; });
    return { ok: res.ok, status: res.status, data: data };
  }

  function render(data, note) {
    box.innerHTML = "";
    if (data.member) box.appendChild(el("p", "muted", memberLine(data.member)));
    if (!data.owner) {
      if (!data.member) {
        box.appendChild(el("p", "muted",
          "Seats come with Studio (5 accounts). A Studio subscription or pack lets you invite 4 people by email from here."));
      }
      return;
    }
    box.appendChild(el("p", "muted", poolLine(data.owner)));
    (data.owner.seats || []).forEach(function (seat) {
      var row = el("p", null, seatLine(seat) + " ");
      var btn = el("button", "btn btn-outline-secondary btn2", "Revoke");
      btn.type = "button";
      btn.onclick = async function () {
        btn.disabled = true;
        var r = await api("DELETE", { email: seat.email });
        if (r.ok) render(r.data, "Seat revoked for " + seat.email + " — freed immediately.");
        else { btn.disabled = false; render(data, r.data.error || "Revoke failed."); }
      };
      row.appendChild(btn);
      box.appendChild(row);
    });
    if (data.owner.used < data.owner.included) {
      var wrap = el("p");
      var input = el("input", "form-control");
      input.type = "email";
      input.placeholder = "teammate@example.com";
      input.setAttribute("aria-label", "Email to invite to a Studio seat");
      input.style.maxWidth = "320px";
      input.style.display = "inline-block";
      var invite = el("button", "btn btn-primary", "Invite to seat");
      invite.type = "button";
      invite.onclick = async function () {
        var email = input.value.trim();
        if (!email) return;
        invite.disabled = true;
        var r = await api("POST", { email: email });
        invite.disabled = false;
        if (r.ok) {
          render(r.data, r.data.duplicate
            ? email + " already holds a seat."
            : "Invited " + email + "." +
              (r.data.email_sent ? " Invite email sent."
                : " " + (r.data.email_note || "")));
          // Tier cache may now include seat/member changes.
          if (window.WS_AUTH.fetchLinkedTier) window.WS_AUTH.fetchLinkedTier();
        } else {
          render(data, r.data.error || "Invite failed.");
        }
      };
      wrap.appendChild(input);
      wrap.appendChild(document.createTextNode(" "));
      wrap.appendChild(invite);
      box.appendChild(wrap);
    }
    if (note) box.appendChild(el("p", "muted", note));
  }

  async function load() {
    var A = window.WS_AUTH;
    if (!A || !A._state().user) {
      loadedFor = null;
      box.innerHTML = "";
      box.appendChild(el("p", "muted", "Sign in to manage Studio seats."));
      return;
    }
    if (loadedFor === A._state().user.id) return;
    loadedFor = A._state().user.id;
    box.innerHTML = "";
    box.appendChild(el("p", "muted", "Loading seats…"));
    try {
      var r = await api("GET");
      if (r.ok) render(r.data);
      else {
        box.innerHTML = "";
        box.appendChild(el("p", "muted",
          "Seats unavailable: " + (r.data.error || "unknown error")));
      }
    } catch (e) {
      box.innerHTML = "";
      box.appendChild(el("p", "muted", "Seats unavailable — network error."));
    }
  }
  if (window.WS_AUTH && window.WS_AUTH._onChange) window.WS_AUTH._onChange(load);
  load();

  return { poolLine: poolLine, seatLine: seatLine, memberLine: memberLine };
});
