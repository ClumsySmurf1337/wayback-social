import json, subprocess
closes = {
 21: "Closed 2026-12-11: live free search verified on production after batch 1+2 merge (PR #36, merge 980c64d). Signed-out search @jack X 20060101-20231231 on deletedproof.northforgelabs.dev: 67 captures found, 20 rows rendered (Wayback 40, Arquivo.pt 20, Ghostarchive 7), honest partial-source status line. Root cause of the long block was the Turnstile widget domain list missing the branded subdomains; bot check currently disabled by John's call with server-side caps/rate limits as mitigation.",
 19: "Closed 2026-12-11: dynamic per-subdomain branding live and verified on production: apex ArchiveCheck, app. DeletedProof, verify. HandleHistory titles/brands confirmed in live validation 2026-12-11 (osint./legal. same mechanism, web/brands.json source of truth).",
 16: "Closed 2026-12-11: CLI command box removed; live validation of pricing/dashboard/home found no CLI or 'command line' text. CLI remains internal only.",
 17: "Closed 2026-12-11: live browser search works on production via server proxies (no archive.org CORS path): 67 captures/20 rows signed-out on deletedproof.northforgelabs.dev, 2026-12-11.",
 9: "Closed 2026-12-11: Trust & safety page live (web/trust.html, FCRA disclaimer + honest-limits wording), linked in nav on production.",
}
for n, body in closes.items():
    for tool, args in [
        ("add_issue_comment", {"owner":"ClumsySmurf1337","repo":"wayback-social","issue_number":n,"body":body}),
        ("issue_write", {"owner":"ClumsySmurf1337","repo":"wayback-social","issue_number":n,"method":"update","state":"closed"}),
    ]:
        r = subprocess.run(["/opt/hatch/bin/github","call-tool","--name",tool,"--arguments-json",json.dumps(args)],
                           capture_output=True, text=True, timeout=300)
        print(n, tool, r.returncode, (r.stdout or r.stderr)[:160], flush=True)
