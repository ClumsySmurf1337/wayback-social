"""Create ArchiveCheck Stripe webhook endpoints (sandbox+live) and store
signing secrets into Cloudflare Pages env. Secrets never printed."""
import json, subprocess, sys

EVENTS = ["checkout.session.completed","checkout.session.async_payment_failed",
 "charge.refunded","charge.dispute.created","customer.subscription.created",
 "customer.subscription.updated","customer.subscription.deleted",
 "invoice.payment_succeeded","invoice.payment_failed"]

def stripe(tool, args):
    r = subprocess.run(['/opt/hatch/bin/stripe','call-tool','--name',tool,
                        '--arguments-json',json.dumps(args)],
                       capture_output=True, text=True, timeout=300)
    if not r.stdout.strip():
        raise SystemExit('stripe error: ' + r.stderr[-800:])
    d = json.loads(r.stdout)
    text = d['result']['content'][0]['text']
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        raise SystemExit('stripe error: ' + text[:800])

def cf(code):
    r = subprocess.run(['/opt/hatch/bin/cloudflare','execute','--arguments-json',
                        json.dumps({'code': code})], capture_output=True, text=True, timeout=900)
    return r.stdout[-2000:]

def make_endpoint(ctx, livemode, url, desc):
    existing = stripe('stripe_api_read', {"stripe_api_operation_id":"GetWebhookEndpoints",
                                          "livemode":livemode,"stripe_context":ctx})
    for e in existing.get('data', []):
        if e['url'] == url and e.get('status') == 'enabled' and len(e.get('enabled_events', [])) >= len(EVENTS):
            print(desc, 'endpoint exists', e['id'], '(secret not retrievable)')
            return None
    res = stripe('stripe_api_write', {"stripe_api_operation_id":"PostWebhookEndpoints",
        "livemode":livemode,"stripe_context":ctx,
        "parameters":{"url":url,"enabled_events":EVENTS,"description":desc}})
    print(desc, 'created', res.get('id'), 'secret_present', bool(res.get('secret')))
    return res.get('secret')

def set_env(env_name, var, value):
    js = """async () => {
      const acct = "9ea150e75aa3812cbaea8ae80bfe2f8d";
      const p = await cloudflare.request({ method: "GET",
        path: "/accounts/" + acct + "/pages/projects/deletedproof" });
      const dc = p.result.deployment_configs;
      dc[%s].env_vars = dc[%s].env_vars || {};
      dc[%s].env_vars[%s] = { type: "secret_text", value: %s };
      const patched = await cloudflare.request({ method: "PATCH",
        path: "/accounts/" + acct + "/pages/projects/deletedproof",
        body: { deployment_configs: dc } });
      return { patch_success: patched.success,
               vars: Object.keys(dc[%s].env_vars) };
    }""" % (json.dumps(env_name), json.dumps(env_name), json.dumps(env_name),
            json.dumps(var), json.dumps(value), json.dumps(env_name))
    print(env_name, var, cf(js)[:600])

if __name__ == '__main__':
    mode = sys.argv[1]
    if mode == 'sandbox':
        s = make_endpoint('acct_1TqN24GnFHTsoY17', False,
            'https://develop.deletedproof.pages.dev/api/stripe-webhook',
            'ArchiveCheck sandbox webhook (preview)')
        if s: set_env('preview', 'STRIPE_WEBHOOK_SECRET_SANDBOX', s)
    elif mode == 'live':
        s = make_endpoint('acct_1TqN1vGW6yc5Tf5G', True,
            'https://deletedproof.northforgelabs.dev/api/stripe-webhook',
            'ArchiveCheck live webhook')
        if s: set_env('production', 'STRIPE_WEBHOOK_SECRET', s)
