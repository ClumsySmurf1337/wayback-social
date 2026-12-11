"""Create live subscription prices + pass products/prices + payment links.
Idempotent-ish: checks existing prices by metadata/amount first.
Prints IDs/URLs only."""
import json, subprocess

CTX = 'acct_1TqN1vGW6yc5Tf5G'
def stripe(tool, args):
    args.update({"livemode": True, "stripe_context": CTX})
    r = subprocess.run(['/opt/hatch/bin/stripe','call-tool','--name',tool,
                        '--arguments-json',json.dumps(args)],
                       capture_output=True, text=True, timeout=300)
    if not r.stdout.strip(): raise SystemExit('stripe error: ' + r.stderr[-600:])
    d = json.loads(r.stdout)
    text = d['result']['content'][0]['text']
    try: return json.loads(text)
    except json.JSONDecodeError: raise SystemExit('stripe error: ' + text[:600])

TIER_PRODUCTS = {"starter":"prod_VhqhukuyVGq7aQ","pro":"prod_Vhqhzh5djF0FE9","studio":"prod_VhqhwFX9BzlrYV"}
SUBS = [("starter","month",900),("starter","year",9000),("pro","month",1900),
        ("pro","year",19000),("studio","month",4900),("studio","year",49000)]
PASSES = [("sample","ArchiveCheck Sample pass — 24 hours Starter + 1 evidence report",50,"starter"),
          ("taster","ArchiveCheck Taster — 7 days Starter + 1 evidence report",100,"starter"),
          ("week_pro","ArchiveCheck Week Pro — 7 days Pro + 1 evidence report",500,"pro")]

existing_prices = stripe('stripe_api_read', {"stripe_api_operation_id":"GetPrices",
    "parameters":{"limit":100,"active":True}})['data']
def find_price(product, amount, interval=None):
    for p in existing_prices:
        rec = (p.get('recurring') or {}).get('interval')
        if p['product']==product and p['unit_amount']==amount and rec==interval:
            return p['id']
    return None

out = {}
for tier, period, amount in SUBS:
    pid = find_price(TIER_PRODUCTS[tier], amount, period)
    if not pid:
        res = stripe('stripe_api_write', {"stripe_api_operation_id":"PostPrices",
            "parameters":{"product":TIER_PRODUCTS[tier],"currency":"usd","unit_amount":amount,
              "recurring":{"interval":period},
              "metadata":{"pricing":"launch","product":"archivecheck","tier":tier,"billing_period":period}}})
        pid = res['id']
    out[f"sub_{tier}_{period}"] = pid
    print(f"sub {tier} {period} {pid}")

products = stripe('stripe_api_read', {"stripe_api_operation_id":"GetProducts",
    "parameters":{"limit":100,"active":True}})['data']
for kind, name, amount, tier in PASSES:
    prod = next((p for p in products if (p.get('metadata') or {}).get('kind')==kind
                 and (p.get('metadata') or {}).get('product')=='archivecheck'), None)
    if not prod:
        prod = stripe('stripe_api_write', {"stripe_api_operation_id":"PostProducts",
            "parameters":{"name":name,"metadata":{"kind":kind,"tier":tier,"product":"archivecheck","pricing":"launch"}}})
    pid = find_price(prod['id'], amount)
    if not pid:
        res = stripe('stripe_api_write', {"stripe_api_operation_id":"PostPrices",
            "parameters":{"product":prod['id'],"currency":"usd","unit_amount":amount,
              "metadata":{"kind":kind,"tier":tier,"product":"archivecheck","pricing":"launch"}}})
        pid = res['id']
    out[f"pass_{kind}"] = pid
    print(f"pass {kind} product {prod['id']} price {pid}")

# Payment links for subs + passes
links = stripe('stripe_api_read', {"stripe_api_operation_id":"GetPaymentLinks",
    "parameters":{"limit":100,"active":True}})['data']
def find_link(price_id):
    for l in links:
        for item in (l.get('line_items') or {}).get('data', []):
            if (item.get('price') or {}).get('id') == price_id: return l['url']
    return None

for key, pid in list(out.items()):
    url = find_link(pid)
    if not url:
        meta = {"product":"archivecheck","pricing":"launch"}
        if key.startswith('sub_'):
            _, tier, period = key.split('_'); meta.update({"tier":tier,"billing_period":period})
            params = {"line_items":[{"price":pid,"quantity":1}],"metadata":meta,
                      "subscription_data":{"metadata":{"tier":tier,"billing_period":period,"product":"archivecheck"}}}
        else:
            kind = key[5:]; meta.update({"kind":kind})
            params = {"line_items":[{"price":pid,"quantity":1}],"metadata":meta,
                      "customer_creation":"if_required"}
        res = stripe('stripe_api_write', {"stripe_api_operation_id":"PostPaymentLinks","parameters":params})
        url = res['url']
    out[key+"_link"] = url
    print(key, url)
json.dump(out, open('/tmp/live-catalog.json','w'), indent=2)
