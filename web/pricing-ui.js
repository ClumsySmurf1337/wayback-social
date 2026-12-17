/* wayback-social web console — pricing UI (plans + feature chart).
 * Extracted from console.js so that file stays under the ~500-line
 * ceiling. Loaded on pricing.html (it used to live on the homepage);
 * it uses that page's globals (cfg, $, showDlg). No build step.
 */
(function () {
  "use strict";

  // Checkout is swappable: ?checkout=paddle|stripe|gumroad|email, or
  // ?ab=paddle-stripe splits visitors 50/50 (stored per session).
  // Lemon Squeezy is closed (16 Nov 2026) — never a provider here.
  function activeProvider() {
    // URL provider switching is a staging-only seller test: on
    // production hosts ?checkout=/?ab= are ignored entirely.
    if (hostClass(currentHostname()) !== "test") return cfg.CHECKOUT.provider;
    const q = new URLSearchParams(location.search);
    const want = q.get("checkout");
    if (want && cfg.CHECKOUT.links[want]) return want;
    const ab = q.get("ab");
    if (ab) {
      const [a, b] = ab.split("-");
      if (cfg.CHECKOUT.links[a] && cfg.CHECKOUT.links[b]) {
        let pick = sessionStorage.getItem("ws-ab");
        if (!pick) { pick = Math.random() < 0.5 ? a : b; sessionStorage.setItem("ws-ab", pick); }
        return pick;
      }
    }
    return cfg.CHECKOUT.provider;
  }
  const PROVIDER_LABEL = { paddle: "Paddle", stripe: "Stripe", gumroad: "Gumroad", email: "Email order", lemon: "Lemon Squeezy (closed — do not use)" };

  // --- Subscription pricing (#33) ----------------------------------
  // Prices come from cfg.SUBSCRIPTION_PRICING (generated from
  // pricing.yaml by scripts/sync_pricing.py): Starter $9/mo,
  // Pro $19/mo, Studio $49/mo; annual = 2 months free
  // ($90/$190/$490). Bundle is one-time-only; one-time packs stay
  // alongside. Checkout keys (starter_monthly, …) resolve through
  // cfg.CHECKOUT.links — sandbox links on *.pages.dev/localhost,
  // live links on production hosts; a REPLACE_* live placeholder
  // keeps the button disabled ("coming soon") rather than sending
  // real visitors to a test checkout. Caps match pricing.yaml;
  // Studio evidence reports are a finite 10/month while subscribed,
  // never "unlimited".
  const SUB_FALLBACK = {
    starter: { monthly: 9, annual: 90, checkout_monthly: "starter_monthly", checkout_annual: "starter_annual" },
    pro: { monthly: 19, annual: 190, checkout_monthly: "pro_monthly", checkout_annual: "pro_annual" },
    studio: { monthly: 49, annual: 490, checkout_monthly: "studio_monthly", checkout_annual: "studio_annual" },
  };
  function subPricing() { return cfg.SUBSCRIPTION_PRICING || SUB_FALLBACK; }
  // Sub-card features derive from cfg.PRICING (generated from
  // pricing.yaml, #119) so caps cannot drift from the one-time
  // cards; subscription-only lines (cloud packs, monthly credits)
  // are appended, Studio evidence becomes per-month.
  function subFeatures(tier) {
    const entry = (cfg.PRICING || []).find(p => p.id === tier);
    let feats = entry && entry.features ? entry.features.slice() : [];
    feats = feats.map(f => f.replace(
      "10 evidence-pack reports included",
      "Evidence-pack reports — 10 per month while subscribed"));
    if (tier !== "free") {
      feats.push("Cloud-saved packs", "Monthly text-fetch credits");
    }
    if (tier === "studio") {
      if (!feats.some(f => /evidence-pack reports/i.test(f))) {
        feats.push("Evidence-pack reports — 10 per month while subscribed");
      }
      feats.push("Priority email support");
    }
    return feats;
  }
  function subCards(period) {
    const sp = subPricing();
    const annual = period === "annual";
    const per = (tier) => annual ? sp[tier].annual : sp[tier].monthly;
    const cadence = annual ? "per year" : "per month";
    const cta = (tier, name) => "Subscribe — $" + per(tier) + (annual ? "/yr" : "/mo");
    const key = (tier) => annual ? sp[tier].checkout_annual : sp[tier].checkout_monthly;
    const equiv = (tier) => annual
      ? "Two months free — works out at $" + (sp[tier].annual / 12).toFixed(2) + " a month. "
      : "";
    const bundle = (cfg.PRICING || []).find(p => p.id === "bundle") || {};
    return [
      { id: "free", name: "Free", price: "$0", cadence: "forever", blurb: "Try it: free search, no account needed.", features: subFeatures("free"), cta: "Start free", checkout: null },
      { id: "starter-sub", name: "Starter", price: "$" + per("starter"), cadence, blurb: equiv("starter") + "For checking a few profiles a month.", features: subFeatures("starter"), cta: cta("starter"), checkout: key("starter") },
      { id: "pro-sub", name: "Pro", price: "$" + per("pro"), cadence, featured: true, blurb: equiv("pro") + "For regular checks: catfish, brand, research.", features: subFeatures("pro"), cta: cta("pro"), checkout: key("pro") },
      { id: "studio-sub", name: "Studio", price: "$" + per("studio"), cadence, blurb: equiv("studio") + "For professionals who need evidence packs.", features: subFeatures("studio"), cta: cta("studio"), checkout: key("studio") },
      { id: "bundle", name: bundle.name || "All-in Bundle", price: bundle.price || "$59", cadence: "once", blurb: "Every pack, one payment — no subscription.", features: ["Everything in Studio, one-time", "Launch price — " + (bundle.regular || "$147") + " after launch"], cta: bundle.cta ? bundle.cta + " once" : "Buy Bundle — $59 once", checkout: "bundle" },
    ];
  }
  const SUBSCRIPTION = { monthly: subCards("monthly"), annual: subCards("annual") };

  // Host class for checkout-link selection: preview (*.pages.dev)
  // and localhost are test; everything else (production hosts and
  // any unknown host) is live — the safe direction, since a live
  // placeholder disables the button instead of leaking a test link.
  function hostClass(hostname) {
    const h = String(hostname || "").toLowerCase();
    if (h === "localhost" || h === "127.0.0.1" || h.endsWith(".pages.dev")) return "test";
    return "live";
  }
  function currentHostname() {
    try { return location.hostname || ""; } catch (e) { return ""; }
  }
  // Resolve a CHECKOUT link key to a URL for this host, or null
  // when it is a placeholder / not connected. String values are
  // host-independent (one-time packs); {test, live} objects pick
  // by host class (subscriptions).
  function resolveCheckoutLink(key, hostname, provider) {
    const prov = provider || activeProvider();
    const links = cfg.CHECKOUT && cfg.CHECKOUT.links && cfg.CHECKOUT.links[prov];
    let link = links && links[key];
    if (link && typeof link === "object") link = link[hostClass(hostname == null ? currentHostname() : hostname)];
    if (!link || typeof link !== "string" || link.includes("REPLACE")) return null;
    return link;
  }
  // Zero-paste linking: a signed-in buyer's Clerk user id rides as
  // client_reference_id so the webhook attaches the purchase to
  // the account. Signed out: link unchanged (email claim later).
  function appendClientReference(link) {
    try {
      const A = window.WS_AUTH;
      const user = A && A._state && A._state().user;
      if (!user || !user.id || !/^https?:/.test(link)) return link;
      const u = new URL(link);
      u.searchParams.set("client_reference_id", user.id);
      return u.toString();
    } catch (e) { return link; }
  }
  // Account-first (John): checkout requires sign-in so the plan
  // lands on the account automatically — no keys to paste, ever.
  function signedInUser() {
    try { const A = window.WS_AUTH; return (A && A._state && A._state().user) || null; }
    catch (e) { return null; }
  }
  function requireSignIn() {
    if (signedInUser()) return true;
    const A = window.WS_AUTH;
    if (A && typeof A.openSignIn === "function") { A.openSignIn(); return false; }
    showDlg("Sign in first", "Create a free account or sign in first — your plan lands on your account automatically and follows you across devices. No keys to paste. Free search needs no account.");
    return false;
  }
  function checkoutUrl(key, hostname, provider) {
    const link = resolveCheckoutLink(key, hostname, provider);
    return link ? appendClientReference(link) : null;
  }

  function plansNote(text) {
    // One note under the plans: remove the previous one first, so
    // switching billing periods never stacks duplicate notes.
    // Guarded: the node test harness's fake document returns a bare
    // element for any id, with no .remove() / .after() methods.
    const old = document.getElementById("checkout-note");
    if (old && typeof old.remove === "function") old.remove();
    const note = document.createElement("p");
    note.id = "checkout-note";
    note.className = "muted";
    note.innerHTML = text;
    const plans = $("plans");
    if (plans && typeof plans.after === "function") plans.after(note);
  }
  function renderPlans() {
    const prov = activeProvider();
    // Each paid card states WHY the price is low and HOW LONG it lasts:
    // the launch note (pricing.yaml, single source of truth) plus this
    // pack's own launch-vs-regular prices. Regular price is struck
    // through next to the launch price above; there is no countdown
    // (no backend buyer count — see pricing.yaml).
    $("plans").innerHTML = cfg.PRICING.map(p => `<div class="plan card shadow-sm ${p.featured ? "featured" : ""}">
    ${p.featured ? '<span class="badge text-bg-primary">RECOMMENDED</span>' : ""}
    <h3>${p.name}</h3><div class="price">${p.regular ? `<span class="strike">${p.regular}</span>` : ""}${p.price} <small>${p.cadence}</small></div>
    ${p.regular ? `<p class="muted" style="font-size:13px;margin:6px 0 0"><b>Launch price.</b> ${cfg.LAUNCH_NOTE || ""} This pack: ${p.price} now, ${p.regular} after launch.</p>` : ""}
    <p class="muted">${p.blurb}</p><ul>${p.features.map(f => `<li>${f}</li>`).join("")}</ul>
    <button class="btn btn-primary" data-plan="${p.id}">${p.cta}</button></div>`).join("");
    plansNote(`Secure checkout via <b>${PROVIDER_LABEL[prov] || prov}</b> · Sign in first — your plan lands on your account automatically. Secure checkout opens in a new tab.`);
    document.querySelectorAll("[data-plan]").forEach(b => b.onclick = () => {
      const p = cfg.PRICING.find(x => x.id === b.dataset.plan);
      if (!p.checkout) { showDlg("Free — you're already in", "No payment needed. The free search is on the homepage."); return; }
      if (!requireSignIn()) return;
      const link = checkoutUrl(p.checkout, null, prov);
      if (!link) { showDlg("Checkout not connected yet", `${p.name} (${p.price} ${p.cadence}) via ${PROVIDER_LABEL[prov] || prov} — checkout isn't connected yet. Please check back soon.`); return; }
      window.open(link, "_blank");
    });
  }
  function renderSubscription(period) {
    const plans = subCards(period === "annual" ? "annual" : "monthly");
    const prov = activeProvider();
    const isTest = hostClass(currentHostname()) === "test";
    $("plans").innerHTML = plans.map(p => {
      const link = p.checkout ? checkoutUrl(p.checkout, null, prov) : null;
      const disabled = p.checkout && !link;
      return `<div class="plan card shadow-sm ${p.featured ? "featured" : ""}">
    ${p.featured ? '<span class="badge text-bg-primary">RECOMMENDED</span>' : ""}
    <h3>${p.name}</h3><div class="price">${p.price} <small>${p.cadence}</small></div>
    <p class="muted">${p.blurb}</p><ul>${p.features.map(f => `<li>${f}</li>`).join("")}</ul>
    <button class="btn btn-primary" data-sub-plan="${p.id}"${disabled ? " disabled" : ""}>${disabled ? "Subscribe — coming soon" : p.cta}</button></div>`;
    }).join("");
    const anySubLink = plans.some(p => p.checkout && p.checkout !== "bundle" && checkoutUrl(p.checkout, null, prov));
    plansNote(isTest
      ? `Preview checkout: subscription buttons open Stripe <b>test</b> checkout (no real charge). One-time packs are on the <b>One-time</b> tab.`
      : anySubLink
        ? `Secure subscription checkout via <b>Stripe</b> — cancel anytime from your dashboard. One-time packs are on the <b>One-time</b> tab.`
        : `Subscription checkout is coming soon — prices above are final, and the Bundle button works today. One-time packs are on the <b>One-time</b> tab.`);
    document.querySelectorAll("[data-sub-plan]").forEach(b => b.onclick = () => {
      const p = plans.find(x => x.id === b.dataset.subPlan);
      if (!p.checkout) { showDlg("Free — you're already in", "No payment needed. The free search is on the homepage."); return; }
      if (!requireSignIn()) return;
      const link = checkoutUrl(p.checkout, null, prov);
      if (!link) { showDlg("Subscriptions coming soon", `${p.name} (${p.price} ${p.cadence}) — subscription checkout is coming soon. One-time packs work today, on the One-time tab.`); return; }
      window.open(link, "_blank");
    });
  }
  // Billing-period switch on pricing.html: one-time renders the real
  // one-time packs (renderPlans), monthly/annual render the approved
  // subscription prices (renderSubscription). The feature chart is
  // period-independent (same caps), and the launch note only applies
  // to one-time packs.
  function renderPeriod(period) {
    document.querySelectorAll("[data-period]").forEach(b => b.setAttribute("aria-pressed", b.dataset.period === period ? "true" : "false"));
    const ln = $("launch-note");
    if (period === "onetime") {
      if (ln) ln.hidden = false;
      renderPlans();
    } else {
      if (ln) ln.hidden = true;
      renderSubscription(period);
    }
    renderChart();
  }
  // #120: once started_on + launch.days passes, the launch claim
  // must not keep showing. Buyer-count end is checked server-side
  // (admin launch_status) and swapped by runbook.
  function launchEnded(now) {
    const end = cfg.LAUNCH_END;
    if (!end || !end.started_on) return false;
    const start = Date.parse(end.started_on + "T00:00:00Z");
    if (isNaN(start)) return false;
    return (now || Date.now()) >= start + (end.days || 90) * 86400000;
  }
  function renderChart() {
    const rows = cfg.FEATURE_CHART || [];
    const cols = ["free", "starter", "pro", "studio", "bundle"];
    const tb = document.querySelector("#chart tbody");
    if (tb) tb.innerHTML = rows.map(r => `<tr><th scope="row">${r.label}</th>${
      cols.map(t => `<td>${(r.values && r.values[t]) || "—"}</td>`).join("")}</tr>`).join("");
    const ln = $("launch-note");
    if (ln && launchEnded()) {
      ln.innerHTML = "<b>Launch pricing has ended</b> — regular prices apply.";
    } else if (ln && cfg.LAUNCH_NOTE) {
      const regs = cfg.PRICING.filter(p => p.regular)
        .map(p => `${p.name} ${p.regular}`).join(" · ");
      ln.innerHTML = `<b>${cfg.LAUNCH_NOTE}</b> Regular prices: ${regs}.`;
    }
  }
  // --- Trial / sample passes (#34) ---------------------------------
  // The strip in pricing.html: free trial (account-only, POST
  // /api/trial) + paid passes (Stripe checkout keys sample /
  // taster / week_pro, {test, live} host-selected like subs). A
  // REPLACE_* placeholder keeps that pass button disabled with a
  // "coming soon" label — never a dead link, never a fake sale.
  // Copy stays honest: durations, once-per-account, no card for
  // the trial, lapses to free, no auto-renew/charge.
  // Labels derive from cfg.PASSES (pricing.yaml via sync, #119);
  // fallbacks keep the strip working if config predates PASSES.
  function passLabel(kind, fallback) {
    const def = cfg.PASSES && cfg.PASSES[kind];
    if (!def) return fallback;
    if (kind === "trial") return "Start " + def.days + "-day free trial";
    const name = { sample: "Sample pass", taster: "Taster", week_pro: "Week Pro" }[kind];
    return name + " — $" + (def.price_cents / 100).toFixed(2).replace(/\.00$/, "");
  }
  const PASS_BUTTONS = {
    trial:    { label: passLabel("trial", "Start 7-day free trial") },
    sample:   { label: passLabel("sample", "Sample pass — $0.50"), checkout: "sample" },
    taster:   { label: passLabel("taster", "Taster — $1"), checkout: "taster" },
    week_pro: { label: passLabel("week_pro", "Week Pro — $5"), checkout: "week_pro" },
  };
  function passNote(text) {
    const el = document.getElementById("pass-note");
    if (el) el.textContent = text;
  }
  async function startTrial() {
    const A = window.WS_AUTH;
    const user = A && A._state && A._state().user;
    if (!user) {
      if (A && typeof A.openSignIn === "function") { A.openSignIn(); return; }
      showDlg("Sign in first", "The free trial attaches to your account (one per account, no card). Sign in, then start it here — it runs for 7 days and lapses to Free.");
      return;
    }
    let token = null;
    try { token = A.getSessionToken ? await A.getSessionToken() : null; } catch (e) {}
    if (!token) {
      showDlg("Sign in first", "Your session could not be read — sign in again, then start the trial.");
      return;
    }
    let res = null, data = null;
    try {
      res = await fetch("/api/trial", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
      });
      data = await res.json().catch(() => null);
    } catch (e) {
      showDlg("Trial could not start", "The trial request did not reach the server. Check your connection and try again — nothing was charged (the trial is free).");
      return;
    }
    if (res.ok && data && data.ok) {
      const until = data.pass && data.pass.expires_at
        ? new Date(data.pass.expires_at * 1000).toLocaleDateString() : "7 days from now";
      passNote("Trial active: Starter caps until " + until + ". No card taken — it lapses to Free.");
      showDlg("Trial started", "Starter caps for 7 days (until " + until + "), no evidence reports, no card taken. When it ends your account drops back to Free — nothing renews and nothing is charged.");
      if (A.fetchLinkedTier) A.fetchLinkedTier().catch(() => {});
      return;
    }
    showDlg("Trial not started",
      (data && data.error) || ("The trial could not start (HTTP " + (res && res.status) + "). Nothing was charged."));
  }
  function wireTrialStrip() {
    document.querySelectorAll("[data-pass]").forEach(b => {
      const kind = b.dataset.pass;
      const def = PASS_BUTTONS[kind];
      if (!def) return;
      if (kind === "trial") {
        b.onclick = () => { startTrial(); };
        return;
      }
      const link = checkoutUrl(def.checkout);
      if (!link) {
        b.disabled = true;
        b.textContent = def.label + " — coming soon";
        b.title = "Pass checkout opens soon — no payment is taken until then";
        return;
      }
      b.onclick = () => {
        if (!requireSignIn()) return;
        const url = checkoutUrl(def.checkout);
        if (!url) {
          showDlg("Pass checkout coming soon", def.label + " — checkout isn't connected yet. Please check back soon.");
          return;
        }
        window.open(url, "_blank");
      };
    });
  }

  // Default period comes from pricing.html (it calls renderPeriod on
  // load); render the one-time packs here so the page is never empty
  // if that call is missing.
  renderPlans();
  renderChart();
  wireTrialStrip();

  if (typeof window !== "undefined") {
    window.WS_PRICING_UI = { renderPlans: renderPlans, renderChart: renderChart, renderSubscription: renderSubscription, renderPeriod: renderPeriod, activeProvider: activeProvider, SUBSCRIPTION: SUBSCRIPTION, subCards: subCards, hostClass: hostClass, resolveCheckoutLink: resolveCheckoutLink, appendClientReference: appendClientReference, checkoutUrl: checkoutUrl, PASS_BUTTONS: PASS_BUTTONS, launchEnded: launchEnded, subFeatures: subFeatures, wireTrialStrip: wireTrialStrip, startTrial: startTrial, requireSignIn: requireSignIn, signedInUser: signedInUser };
  }
})();
