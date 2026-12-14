# SaaS shell research — signed-out vs signed-in (2026-12-14)

John's rule: signed-out = home, sample, limited search only.
Signed-in = dashboard landing with all searching, tabs, account, data.
No dashboard tabs signed out; no login flash signed in.

## What real apps do (public pages/docs viewed, no sign-ups)
- Linear/Stripe/Vercel/Clerk marketing: concise H1, product shown,
  nav = Product/Pricing/Resources + Log in + one Sign up CTA.
  App shell is a different surface after auth; marketing nav does
  not leak into the app, app nav does not leak out.
  (routeless.io/blog/best-saas-websites, adminlte.io SaaS patterns,
  superside.com SaaS home examples — reviewed 2026-11-30 captures.)
- Vercel/Linear/Stripe app: sidebar/topbar, account menu bottom or
  top-right, sign-out ≤2 clicks, skeletons, empty states with one
  primary action, tables/recent activity first.
- Clerk docs: force/fallback redirect after sign-in/up to
  /dashboard; SignIn component cannot render signed-in (redirects
  home) — auth state decides the surface, not the user hunting.
  clerk.com/docs/guides/development/customize-redirect-urls
- shadcn dashboard-01 block: SidebarProvider + AppSidebar (grouped
  NavMain/NavSecondary/NavUser footer) + SiteHeader breadcrumb +
  SectionCards KPI row + chart + DataTable. Adopt layout/language,
  not React/Tailwind stack. ui.shadcn.com/blocks/dashboard
- TailAdmin demo: grouped sidebar (Menu/Support/Others), header
  quick actions + profile, KPI cards w/ % badge, target gauge,
  statistics chart, recent table. Strip admin-only content.
  tailadmin.com/blog/tailadmin-v2, colorlib dashboard examples.
- Figma kits (Pulse, DashStack, shadcn kit, Modernize): sidebar
  240–264px, topbar 56–64px, KPI 3–5 cards, 8/4 chart split,
  recent table, one accent, variables/auto-layout, KPI label
  muted 13–14px + value 28–32px tabular, radius 8–12, 1px border
  OR soft shadow. figma.com/community Pulse kits,
  dpopstudio.co SaaS dashboard specs, wrappixel 2026 roundup.
- Material 3: navigation bar 3–5 destinations, compact only,
  consistent destinations; rail/drawer larger. HIG: tab bar =
  navigation not actions, single-word labels, fewer tabs, keep
  visible, dedicated Search tab allowed.
  developer.android.com navigation-bar, developer.apple.com HIG tab-bars.

## Audit vs ours (before this pass)
Good: bottom nav already auth-split (Search/Sample/Pricing out;
Search/Dashboard/Pricing/Research in), dashboard/research gated
redirect home signed-out, sign-in transition -> dashboard,
skeletons/no-login-flash, KPI/chart/target/recent dashboard.
Leaks: top nav showed Research tools signed-out and no Dashboard
signed-in (except My account button); footer showed
Dashboard/Research signed-out; home marketing accordions/sample/
My-dashboard shown regardless of state; signed-in landing on /
stayed on marketing home instead of dashboard.

## Implemented shell
- Signed-out nav/footer/bottom: Search, Sample (bottom/home),
  Pricing, Guides, Trust + Sign in. No Dashboard/Research anywhere.
- Signed-in nav/footer/bottom: Dashboard, Search, Research,
  Pricing + My account/Sign out. No Sample/marketing accordions.
- Signed-in / -> /dashboard.html unless ?search=1 (New search /
  Search tab use it, so searching stays one tap from dashboard).
- Dashboard order: plan line, KPI usage, chart/target, recent,
  packs, billing/account last (existing, kept).

## Parallel research addendum
Clerk Nov 2026 + Vercel Feb 2026 moved signed-in nav top-tabs ->
sidebar; public sites keep short marketing nav. Stripe sidebar by
jobs; Linear personal-first sidebar. Bottom bar = app chrome only:
signed-out mobile gets sticky top bar, no bottom tabs (implemented).
Figma free kits CC BY 4.0 (credit if copied); TailAdmin/shadcn MIT
pattern-only, no Tailwind beside Bootstrap. Five brands: same IA,
only name/accent/tagline change.
