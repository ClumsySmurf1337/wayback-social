-- 0016: subdomain matches brand (John, 2026-12-17).
-- archivecheck=ArchiveCheck(main), deletedproof=DeletedProof,
-- handlehistory=HandleHistory, posttrace=PostTrace, pastproof=PastProof.
-- Rewrite only canonical/ogImage hosts inside D1 brand snapshots;
-- names/taglines/themes/admin edits untouched. Idempotent.
UPDATE site_brands SET data_json = replace(replace(data_json,
  'app.deletedproof.northforgelabs.dev', 'deletedproof.northforgelabs.dev'),
  'verify.deletedproof.northforgelabs.dev', 'handlehistory.northforgelabs.dev')
  WHERE brand_key IN ('app', 'verify');
UPDATE site_brands SET data_json = replace(data_json,
  'osint.deletedproof.northforgelabs.dev', 'posttrace.northforgelabs.dev')
  WHERE brand_key = 'osint';
UPDATE site_brands SET data_json = replace(data_json,
  'legal.deletedproof.northforgelabs.dev', 'pastproof.northforgelabs.dev')
  WHERE brand_key = 'legal';
UPDATE site_brands SET data_json = replace(data_json,
  'deletedproof.northforgelabs.dev', 'archivecheck.northforgelabs.dev')
  WHERE brand_key = 'apex';
