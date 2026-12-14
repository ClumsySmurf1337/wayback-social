import urllib.request, time, json
def get(name,url,headers=None,timeout=25):
    t=time.time()
    try:
        req=urllib.request.Request(url,headers=headers or {"User-Agent":"ArchiveCheck-probe"})
        with urllib.request.urlopen(req,timeout=timeout) as r:
            b=r.read(200000); print(name,r.status,round(time.time()-t,1),"s",len(b),b[:180].decode('utf-8','replace').replace('\n',' '))
    except Exception as e:
        print(name,"ERR",round(time.time()-t,1),type(e).__name__,str(e)[:160])
get("wayback-cdx","https://web.archive.org/cdx/search/cdx?url=twitter.com/jack/status/*&output=json&limit=3&from=20240101")
get("arquivo-cdx","https://arquivo.pt/textsearch?versionHistory=twitter.com%2Fjack%2Fstatus%2F20&maxItems=50")
get("arquivo-kw","https://arquivo.pt/textsearch?q=just%20setting%20up%20my%20twttr&maxItems=5&prettyPrint=false")
get("ghost","https://ghostarchive.org/search?term=https%3A%2F%2Ftwitter.com%2Fjack%2Fstatus%2F20")
get("cc-index","https://index.commoncrawl.org/collinfo.json")
get("memgator","https://memgator.northforgelabs.dev/timemap/link/https://twitter.com/jack/status/20",{"Accept":"application/link-format","User-Agent":"ArchiveCheck-probe"})
get("bsky","https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=bsky.app")
get("mastodon","https://mastodon.social/api/v1/accounts/lookup?acct=Mastodon")
get("x-oembed","https://publish.twitter.com/oembed?url=https://twitter.com/jack/status/20")
get("yt-oembed","https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=dQw4w9WgXcQ&format=json")
get("tiktok-oembed","https://www.tiktok.com/oembed?url=https://www.tiktok.com/@tiktok/video/7106594312292453675")
get("archive.today","https://archive.ph/newest/https://twitter.com/jack/status/20")
