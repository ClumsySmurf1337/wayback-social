# Alias brand icon/label + sign-in fix — 2026-12-15 (local only, push blocked 403)

John: deletedproof.northforgelabs.dev showed ArchiveCheck, needs DeletedProof;
each alias title/icon/label must match its subdomain brand; sign-in broken.

## Root causes found (live fetch 2026-12-15 ~22:29 EST)
- Server title/og/svg favicon per host were correct, BUT every page linked
  generic green-check /favicon.ico with sizes="any" — Chrome treats ico
  sizes=any as scalable and prefers it over per-brand SVG. No
  apple-touch-icon/manifest/application-name, so iOS/Android label+icon wrong.
- Apex brand name was ArchiveCheck while host is deletedproof.* (John correction).
- CSP missing Clerk-required hosts: *.protect.clerk.com (script/connect/frame),
  img.clerk.com, worker-src blob — Clerk env protect_config loader was blocked.
- Clerk prod env itself OK: /api/config pk_live all 5 hosts, environment 200
  all 5 origins, application_name ArchiveCheck, logo/favicon empty in Clerk
  display config (dashboard step, not code). Dev env 401 dev_browser_unauthenticated
  without browser cookies (expected curl state, not proof preview broken).

## Fix (local, asset 20261215i)
- Apex brand renamed DeletedProof (by ArchiveCheck footer/jsonLd); app
  DeletedProof, verify HandleHistory, osint PostTrace, legal PastProof.
- Per-brand favicon-<key>.ico (16/32/48, sizes declared, never any),
  apple-touch-<key>.png 180, icon-<key>-192/512, manifest-<key>.webmanifest
  name/short_name/theme; root favicon.ico/apple-touch-icon.png/manifest =
  apex DeletedProof. Middleware + branding.js rewrite ico/apple/manifest/
  application-name/apple-mobile-web-app-title per host; brands.json fields
  synced, D1 registry validation/merge, migration 0013 regenerated +
  0015 refreshes untouched seed rows only (live D1 row would override static).
- CSP: protect/img/worker added; Clerk telemetry:false in load options.
- Research trace: Clerk CSP guide (protect/img/worker required) APPLIED;
  favicon guides (ico true sizes, apple 180, manifest 192/512) APPLIED;
  mask-icon/browserconfig REJECTED (obsolete bloat).

## Evidence
- pytest 298 passed/1 skipped; all node web/functions/_lib tests pass
  (middleware 2312 checks). Live sign-in NOT proven — generic subagent
  cannot operate live browser; parent must browser-test sign-in/out all
  5 hosts + preview after push. Push blocked GitHub 403 known, no partial.
- Binary icons/manifests cannot go via push-files UTF-8 route; need
  GitHub web upload or App permission fix including binaries.
