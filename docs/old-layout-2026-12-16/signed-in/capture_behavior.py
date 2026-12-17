#!/usr/bin/env python3
"""Signed-in UI capture + keyboard/semantics/runtime evidence (LOCAL).

Local dev-server (real brand middleware via X-Test-Host, real web/ files)
with stubbed Clerk signed-in user + mocked account APIs — the established
tests/e2e signed_in_page fixture pattern. This proves signed-in UI states
and behavior of the local build; it does NOT prove live sign-in with a
real account on prod/preview hosts (parent live-browser step).
Run: ../../.venv-e2e/bin/python capture_behavior.py  (dev-server on 8917)
"""
import datetime, json, pathlib, subprocess, time, urllib.request
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).parent
SHOTS = ROOT / "screenshots"; SHOTS.mkdir(exist_ok=True)
REPO = ROOT.parents[2]
PORT = 8917; BASE = f"http://127.0.0.1:{PORT}"
HOSTS = [("apex","deletedproof.northforgelabs.dev"),("app","app.deletedproof.northforgelabs.dev"),
 ("verify","verify.deletedproof.northforgelabs.dev"),("osint","osint.deletedproof.northforgelabs.dev"),
 ("legal","legal.deletedproof.northforgelabs.dev"),("preview","develop.deletedproof.pages.dev")]
STATES = [("dashboard-signed-in","/dashboard.html"),("home-signed-in","/?search=1"),("pricing-signed-in","/pricing.html")]
VPS = [("desktop",1280,900),("mobile",390,844)]
INIT = """
window.__internal_ClerkUICtor=function(){};
window.__clerkCalls=[];
window.Clerk={user:{id:"user_e2e_admin",firstName:"E2E Admin",
 primaryEmailAddress:{emailAddress:"e2e@example.com"},
 emailAddresses:[{emailAddress:"e2e@example.com"}]},
 session:{getToken:function(){return Promise.resolve("e2e-token");}},
 load:function(){return Promise.resolve();},addListener:function(){},
 openSignIn:function(){window.__clerkCalls.push("openSignIn");},
 openSignUp:function(){window.__clerkCalls.push("openSignUp");},
 signOut:function(){window.__clerkCalls.push("signOut");window.Clerk.user=null;return Promise.resolve();}};
window.turnstile={render:function(el,o){window.__ts=o&&o.callback;return "w1";},
 execute:function(){if(window.__ts)setTimeout(function(){window.__ts("e2e-token");},10);},
 reset:function(){},remove:function(){}};
try{localStorage.setItem("ws_history",JSON.stringify([
 {at:"2026-12-16T14:00:00.000Z",network:"x",handle:"jack",captures:1928},
 {at:"2026-12-15T14:00:00.000Z",network:"instagram",handle:"sample",captures:42}]));}catch(e){}
"""
MOCKS = {
 "/api/link-licence": {"linked":True,"tier":"studio","email":"e2e@example.com",
   "pass":{"kind":"admin_grant","tier":"studio","status":"active",
     "starts_at":"2026-01-01T00:00:00Z","expires_at":"2126-01-01T00:00:00Z",
     "reports_included":10,"reports_used":1,"reports_remaining":9},
   "subscription":None,"seat":None,"effective_tier":"studio"},
 "/api/trial": {"trial_available":False},
 "/api/packs-list": {"packs":[{"name":"sample-pack.zip","size":12345,"sha256":"a"*64,"uploaded_at":1797379200,"expires_at":1800057600}],"quota":{"used":1,"included":None,"unlimited":True}},
 "/api/credits/balance": {"balance":500,"unlimited":True},
 "/api/evidence-usage": {"used":1,"included":10,"remaining":9},
 "/api/seats": {"seats":[],"total":5,"used":1},
 "/api/config": {"enabled":False},
}
def route_mock(route):
    from urllib.parse import urlparse
    p = urlparse(route.request.url).path
    if p in MOCKS:
        route.fulfill(status=200, content_type="application/json", body=json.dumps(MOCKS[p]))
    elif p.startswith("/api/"):
        route.fulfill(status=200, content_type="application/json", body="{}")
    else:
        route.continue_()

def new_ctx(browser, host, w, h):
    ctx = browser.new_context(viewport={"width":w,"height":h},
        extra_http_headers={"X-Test-Host":host})
    ctx.add_init_script(INIT)
    ctx.route("**/*", route_mock)
    return ctx

SEMANTICS_JS = """() => {
 const q=s=>[...document.querySelectorAll(s)];
 const name=el=>(el.getAttribute('aria-label')||el.innerText||el.value||el.title||'').trim().slice(0,60);
 return {lang:document.documentElement.lang||null,title:document.title,
  landmarks:q('header,nav,main,footer,[role=banner],[role=navigation],[role=main],[role=contentinfo]')
    .map(e=>e.tagName.toLowerCase()+(e.getAttribute('aria-label')?':'+e.getAttribute('aria-label'):'')),
  h1:q('h1').map(e=>e.innerText.trim().slice(0,80)),
  headings:q('h1,h2,h3,h4').map(e=>e.tagName+':'+e.innerText.trim().slice(0,50)),
  inputs_without_label:q('input,select,textarea').filter(e=>e.type!=='hidden'&&
    !e.getAttribute('aria-label')&&!e.getAttribute('aria-labelledby')&&
    !(e.id&&document.querySelector('label[for="'+e.id+'"]'))&&!e.closest('label'))
    .map(e=>e.id||e.name||e.type),
  buttons_without_name:q('button').filter(e=>e.offsetParent!==null&&!name(e)).length,
  links_without_name:q('a[href]').filter(e=>e.offsetParent!==null&&!name(e)&&!e.querySelector('img[alt]')).length,
  imgs_without_alt:q('img').filter(e=>!e.hasAttribute('alt')).length,
  focusable_in_aria_hidden:q('[aria-hidden="true"] a[href],[aria-hidden="true"] button,[aria-hidden="true"] input')
    .filter(e=>e.offsetParent!==null&&e.tabIndex>=0).length,
  positive_tabindex:q('[tabindex]').filter(e=>e.tabIndex>0).length};
}"""

def main():
    proc = subprocess.Popen(["node","scripts/dev-server.mjs",str(PORT)], cwd=REPO,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(60):
            try:
                urllib.request.urlopen(BASE+"/",timeout=2); break
            except Exception: time.sleep(0.3)
        manifest=[]; behavior={"keyboard":{},"semantics":{},"runtime":{}}
        with sync_playwright() as pw:
            import os
            exe=os.path.expanduser("~/.cache/e2e-chrome/chrome-linux64/chrome")
            browser=pw.chromium.launch(executable_path=exe if os.path.exists(exe) else None)
            for hk,host in HOSTS:
                for sk,path in STATES:
                    for vp,w,h in VPS:
                        ctx=new_ctx(browser,host,w,h); pg=ctx.new_page()
                        fname=f"{hk}-{sk}-{vp}.png"; entry={"file":fname,"host":hk,"state":sk,"viewport":vp}
                        try:
                            pg.goto(BASE+path,wait_until="domcontentloaded",timeout=30000)
                            pg.wait_for_timeout(1600)
                            entry["title"]=pg.title()
                            entry["signed_in_visible"]=pg.evaluate(
                              "()=>{const e=document.querySelector('[data-auth-required]');"
                              "return e?!e.hidden:null}")
                            entry["body_has_sign_out"]= "Sign out" in pg.evaluate("document.body.innerText")
                            pg.screenshot(path=str(SHOTS/fname),full_page=True)
                            entry["bytes"]=(SHOTS/fname).stat().st_size; entry["ok"]=True
                        except Exception as e:
                            entry["ok"]=False; entry["error"]=f"{type(e).__name__}: {e}"[:200]
                        manifest.append(entry); print(entry,flush=True); ctx.close()
            # --- behavior: apex brand, desktop ---
            ctx=new_ctx(browser,HOSTS[0][1],1280,900); pg=ctx.new_page()
            for label,path in [("dashboard","/dashboard.html"),("home","/?search=1"),("pricing","/pricing.html")]:
                pg.goto(BASE+path,wait_until="domcontentloaded"); pg.wait_for_timeout(1200)
                behavior["semantics"][label]=pg.evaluate(SEMANTICS_JS)
                pg.evaluate("document.body.focus()")
                seq=[]
                for _ in range(25):
                    pg.keyboard.press("Tab"); pg.wait_for_timeout(60)
                    seq.append(pg.evaluate("""()=>{const e=document.activeElement;
                      if(!e||e===document.body)return null;const s=getComputedStyle(e);
                      return {tag:e.tagName,id:e.id||null,
                       text:(e.innerText||e.value||e.getAttribute('aria-label')||'').trim().slice(0,40),
                       outline:s.outlineStyle+' '+s.outlineWidth,shadow:s.boxShadow!=='none'};}"""))
                behavior["keyboard"][label]={"tab_sequence":[s for s in seq if s],
                  "focus_visible_count":sum(1 for s in seq if s and (not s["outline"].startswith("none") or s["shadow"]))}
            # runtime: dashboard sign-out -> signed-out shell
            pg.goto(BASE+"/dashboard.html",wait_until="domcontentloaded"); pg.wait_for_timeout(1200)
            behavior["runtime"]["dashboard_before_signout"]={
              "account_status":pg.locator("#account-status").inner_text()[:120],
              "tier_badge":pg.locator("#tier-badge").inner_text()[:80],
              "billing_visible":pg.locator("#billing-card").is_visible(),
              "packs_text":pg.locator("#packs-list").inner_text()[:160]}
            pg.click("#account-signout"); pg.wait_for_timeout(2500)
            behavior["runtime"]["after_signout_click"]={
              "clerk_calls":pg.evaluate("window.__clerkCalls"),
              "url":pg.url,
              "auth_state":pg.evaluate("()=>window.WS_AUTH&&WS_AUTH._state?WS_AUTH._state().status:null"),
              "body_excerpt":pg.evaluate("document.body.innerText.slice(0,200)"),
              "auth_required_hidden":pg.evaluate(
                "()=>[...document.querySelectorAll('[data-auth-required]')].every(e=>e.hidden)")}
            ctx.close()
            # runtime: search submit empty + error (mocked archive APIs)
            for label,mode in [("search_empty","empty"),("search_error","error"),("search_loading","loading")]:
                ctx=new_ctx(browser,HOSTS[0][1],1280,900); pg=ctx.new_page()
                def search_route(route,mode=mode):
                    from urllib.parse import urlparse
                    p=urlparse(route.request.url).path
                    if p.startswith("/api/") and p not in MOCKS:
                        if mode=="error":
                            route.fulfill(status=502,content_type="application/json",
                                          body='{"error":"upstream unavailable"}')
                        elif mode=="loading":
                            time.sleep(6); route.fulfill(status=200,content_type="application/json",body="[]")
                        else:
                            route.fulfill(status=200,content_type="application/json",body="[]")
                    else: route_mock(route)
                ctx.unroute("**/*"); ctx.route("**/*",search_route)
                pg.goto(BASE+"/?search=1",wait_until="domcontentloaded"); pg.wait_for_timeout(1200)
                try:
                    pg.fill("#handle","jack",timeout=5000)
                    btn=pg.locator("#go")
                    btn.click(timeout=5000)
                    pg.wait_for_timeout(2500 if mode=="loading" else 9000)
                    behavior["runtime"][label]={
                      "status":pg.evaluate("()=>{const e=document.querySelector('#status');return e?e.innerText.slice(0,300):null}"),
                      "go_disabled":pg.evaluate("()=>{const e=document.querySelector('#go');return e?e.disabled:null}")}
                    pg.screenshot(path=str(SHOTS/f"apex-{label}-desktop.png"),full_page=True)
                    manifest.append({"file":f"apex-{label}-desktop.png","host":"apex","state":label,
                                     "viewport":"desktop","ok":True,
                                     "bytes":(SHOTS/f"apex-{label}-desktop.png").stat().st_size})
                except Exception as e:
                    behavior["runtime"][label]={"error":f"{type(e).__name__}: {e}"[:200]}
                ctx.close()
            browser.close()
        out={"captured_at_utc":datetime.datetime.now(datetime.timezone.utc).isoformat(),
             "environment":"LOCAL dev-server, stubbed Clerk signed-in admin + mocked account APIs; NOT live account/hosts",
             "count":len(manifest),"ok":sum(1 for m in manifest if m["ok"]),
             "manifest":manifest,"behavior":behavior}
        (ROOT/"evidence.json").write_text(json.dumps(out,indent=1))
        print(f"TOTAL {out['ok']}/{out['count']}")
        print(json.dumps(behavior,indent=1)[:6000])
    finally:
        proc.terminate()

if __name__=="__main__": main()
