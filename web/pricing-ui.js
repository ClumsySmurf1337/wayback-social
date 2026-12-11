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

  // --- Subscription pricing (INTERIM — issue #33) --------------------
  // Approved 2026-11-27: Starter $9/mo, Pro $19/mo, Studio $49/mo;
  // annual = 2 months free ($90/$190/$490 per yr); Bundle is
  // one-time-only ($59 launch / $147 regular); one-time packs stay
  // alongside. The subscription build (#33) creates the real Stripe
  // recurring prices + Payment Links and moves this data into
  // pricing.yaml / config.js — until then these cards show the
  // APPROVED prices with buttons that honestly say subscription
  // checkout is coming, never a dead or invented link. The Bundle
  // card inside a subscription view is a real one-time purchase and
  // opens its real Stripe link. Caps match pricing.yaml exactly
  // (free 25/3/3, starter 250/7/10, pro 2,500/14/50, studio
  // 25,000/14/200; Studio evidence reports are a finite 10, never
  // "unlimited").
  const SUBSCRIPTION = {
    monthly: [
      { id: "free", name: "Free", price: "$0", cadence: "forever", blurb: "Try it: free search, no account needed.", features: ["25 captures per search", "3 networks in broad search", "3 batch targets", "CSV export"], cta: "Start free", checkout: null },
      { id: "starter-sub", name: "Starter", price: "$9", cadence: "per month", blurb: "For checking a few profiles a month.", features: ["250 captures per search", "7 networks in broad search", "10 batch targets", "JSON export", "Cloud-saved packs", "Monthly text-fetch credits"], cta: "Subscribe — $9/mo", checkout: "sub" },
      { id: "pro-sub", name: "Pro", price: "$19", cadence: "per month", featured: true, blurb: "For regular checks: catfish, hiring, brand.", features: ["2,500 captures per search", "14 networks in broad search", "50 batch targets", "JSONL + HTML export", "Arquivo.pt keyword search", "Deleted-only diff", "Citations", "Cloud-saved packs", "Monthly text-fetch credits"], cta: "Subscribe — $19/mo", checkout: "sub" },
      { id: "studio-sub", name: "Studio", price: "$49", cadence: "per month", blurb: "For professionals who need evidence packs.", features: ["25,000 captures per search", "14 networks in broad search", "200 batch targets", "Evidence-pack reports — 10 per month while subscribed", "Priority support", "Cloud-saved packs", "Monthly text-fetch credits"], cta: "Subscribe — $49/mo", checkout: "sub" },
      { id: "bundle", name: "All-in Bundle", price: "$59", cadence: "once", blurb: "Every pack, one payment — no subscription.", features: ["Everything in Studio, one-time", "Launch price — $147 after launch"], cta: "Buy Bundle — $59 once", checkout: "bundle" },
    ],
    annual: [
      { id: "free", name: "Free", price: "$0", cadence: "forever", blurb: "Try it: free search, no account needed.", features: ["25 captures per search", "3 networks in broad search", "3 batch targets", "CSV export"], cta: "Start free", checkout: null },
      { id: "starter-sub", name: "Starter", price: "$90", cadence: "per year", blurb: "Two months free — works out at $7.50 a month.", features: ["250 captures per search", "7 networks in broad search", "10 batch targets", "JSON export", "Cloud-saved packs", "Monthly text-fetch credits"], cta: "Subscribe — $90/yr", checkout: "sub" },
      { id: "pro-sub", name: "Pro", price: "$190", cadence: "per year", featured: true, blurb: "Two months free — works out at $15.83 a month.", features: ["2,500 captures per search", "14 networks in broad search", "50 batch targets", "JSONL + HTML export", "Arquivo.pt keyword search", "Deleted-only diff", "Citations", "Cloud-saved packs", "Monthly text-fetch credits"], cta: "Subscribe — $190/yr", checkout: "sub" },
      { id: "studio-sub", name: "Studio", price: "$490", cadence: "per year", featured: false, blurb: "Two months free — works out at $40.83 a month.", features: ["25,000 captures per search", "14 networks in broad search", "200 batch targets", "Evidence-pack reports — 10 per month while subscribed", "Priority support", "Cloud-saved packs", "Monthly text-fetch credits"], cta: "Subscribe — $490/yr", checkout: "sub" },
      { id: "bundle", name: "All-in Bundle", price: "$59", cadence: "once", blurb: "Every pack, one payment — no subscription.", features: ["Everything in Studio, one-time", "Launch price — $147 after launch"], cta: "Buy Bundle — $59 once", checkout: "bundle" },
    ],
  };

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
    $("plans").innerHTML = cfg.PRICING.map(p => `<div class="plan ${p.featured ? "featured" : ""}">
    ${p.featured ? '<span class="badge">RECOMMENDED</span>' : ""}
    <h3>${p.name}</h3><div class="price">${p.regular ? `<span class="strike">${p.regular}</span>` : ""}${p.price} <small>${p.cadence}</small></div>
    ${p.regular ? `<p class="muted" style="font-size:13px;margin:6px 0 0"><b>Launch price.</b> ${cfg.LAUNCH_NOTE || ""} This pack: ${p.price} now, ${p.regular} after launch.</p>` : ""}
    <p class="muted">${p.blurb}</p><ul>${p.features.map(f => `<li>${f}</li>`).join("")}</ul>
    <button class="btn" data-plan="${p.id}">${p.cta}</button></div>`).join("");
    plansNote(`Checkout: <b>${PROVIDER_LABEL[prov] || prov}</b> · Secure checkout opens in a new tab. Seller test: add <code>?checkout=stripe</code> (or paddle / gumroad / email) or <code>?ab=paddle-stripe</code> to swap providers.`);
    document.querySelectorAll("[data-plan]").forEach(b => b.onclick = () => {
      const p = cfg.PRICING.find(x => x.id === b.dataset.plan);
      if (!p.checkout) { showDlg("Free — you're already in", "No payment needed. The free search is on the homepage."); return; }
      const link = cfg.CHECKOUT.links[prov] && cfg.CHECKOUT.links[prov][p.checkout];
      if (!link || link.includes("REPLACE")) { showDlg("Checkout not connected yet", `${p.name} (${p.price} ${p.cadence}) via ${PROVIDER_LABEL[prov] || prov} — checkout isn't connected yet. Please check back soon.`); return; }
      window.open(link, "_blank");
    });
  }
  function renderSubscription(period) {
    const plans = SUBSCRIPTION[period] || SUBSCRIPTION.monthly;
    const prov = activeProvider();
    $("plans").innerHTML = plans.map(p => `<div class="plan ${p.featured ? "featured" : ""}">
    ${p.featured ? '<span class="badge">RECOMMENDED</span>' : ""}
    <h3>${p.name}</h3><div class="price">${p.price} <small>${p.cadence}</small></div>
    <p class="muted">${p.blurb}</p><ul>${p.features.map(f => `<li>${f}</li>`).join("")}</ul>
    <button class="btn" data-sub-plan="${p.id}">${p.cta}</button></div>`).join("");
    plansNote(`Subscription checkout opens with the next update (issue #33) — the prices above are the approved ones, and the Bundle button works today. One-time packs are on the <b>One-time</b> tab.`);
    document.querySelectorAll("[data-sub-plan]").forEach(b => b.onclick = () => {
      const p = plans.find(x => x.id === b.dataset.subPlan);
      if (!p.checkout) { showDlg("Free — you're already in", "No payment needed. The free search is on the homepage."); return; }
      if (p.checkout === "bundle") {
        const link = cfg.CHECKOUT.links[prov] && cfg.CHECKOUT.links[prov].bundle;
        if (!link || link.includes("REPLACE")) { showDlg("Checkout not connected yet", `All-in Bundle ($59 once) via ${PROVIDER_LABEL[prov] || prov} — checkout isn't connected yet. Please check back soon.`); return; }
        window.open(link, "_blank");
        return;
      }
      showDlg("Subscriptions coming soon", `${p.name} (${p.price} ${p.cadence}) — subscription checkout opens with the next update. One-time packs work today, on the One-time tab.`);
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
  function renderChart() {
    const rows = cfg.FEATURE_CHART || [];
    const cols = ["free", "starter", "pro", "studio", "bundle"];
    const tb = document.querySelector("#chart tbody");
    if (tb) tb.innerHTML = rows.map(r => `<tr><th>${r.label}</th>${
      cols.map(t => `<td>${(r.values && r.values[t]) || "—"}</td>`).join("")}</tr>`).join("");
    const ln = $("launch-note");
    if (ln && cfg.LAUNCH_NOTE) {
      const regs = cfg.PRICING.filter(p => p.regular)
        .map(p => `${p.name} ${p.regular}`).join(" · ");
      ln.innerHTML = `<b>${cfg.LAUNCH_NOTE}</b> Regular prices: ${regs}.`;
    }
  }
  // Default period comes from pricing.html (it calls renderPeriod on
  // load); render the one-time packs here so the page is never empty
  // if that call is missing.
  renderPlans();
  renderChart();

  if (typeof window !== "undefined") {
    window.WS_PRICING_UI = { renderPlans: renderPlans, renderChart: renderChart, renderSubscription: renderSubscription, renderPeriod: renderPeriod, activeProvider: activeProvider, SUBSCRIPTION: SUBSCRIPTION };
  }
})();
