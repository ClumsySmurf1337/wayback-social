"""Set ADMIN_SECRET (generated, saved chmod600 locally) + licence private
key (read from .licence-keygen.txt) into Cloudflare Pages env, both envs.
Values never printed."""
import json, os, re, secrets, subprocess

BASE = os.path.expanduser('~/workspace/wayback-social')
admin_path = os.path.join(BASE, '.admin-secret.txt')
if os.path.exists(admin_path):
    admin = open(admin_path).read().strip()
else:
    admin = secrets.token_urlsafe(32)
    with open(admin_path, 'w') as f: f.write(admin + '\n')
    os.chmod(admin_path, 0o600)
print('admin secret ready, len', len(admin))

keygen = open(os.path.join(BASE, '.licence-keygen.txt')).read()
m = re.search(r'-----BEGIN PRIVATE KEY-----.*?-----END PRIVATE KEY-----', keygen, re.S)
priv = m.group(0) + '\n'
print('private key parsed, len', len(priv))

js = """async () => {
  const acct = "9ea150e75aa3812cbaea8ae80bfe2f8d";
  const p = await cloudflare.request({ method: "GET",
    path: "/accounts/" + acct + "/pages/projects/deletedproof" });
  const dc = p.result.deployment_configs;
  for (const e of ["production", "preview"]) {
    dc[e].env_vars = dc[e].env_vars || {};
    dc[e].env_vars.ADMIN_SECRET = { type: "secret_text", value: %s };
    dc[e].env_vars.LICENCE_ED25519_PRIVATE_KEY = { type: "secret_text", value: %s };
  }
  const patched = await cloudflare.request({ method: "PATCH",
    path: "/accounts/" + acct + "/pages/projects/deletedproof",
    body: { deployment_configs: dc } });
  return { patch_success: patched.success,
           prod_vars: Object.keys(dc.production.env_vars),
           preview_vars: Object.keys(dc.preview.env_vars) };
}""" % (json.dumps(admin), json.dumps(priv))
r = subprocess.run(['/opt/hatch/bin/cloudflare','execute','--arguments-json',
                    json.dumps({'code': js})], capture_output=True, text=True, timeout=900)
print(r.stdout[-1500:]); print(r.stderr[-300:])
