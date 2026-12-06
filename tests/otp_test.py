"""OTP (Firebase ID token) server tests. Args: BASE DATA OTPDIR"""
import json, os, sys, time, subprocess, urllib.request, urllib.error, http.cookiejar
BASE, DATA, D = sys.argv[1], sys.argv[2], sys.argv[3]
PID = "sovamart-test"
res = []
def check(n, c, d=""): res.append(c); print(("PASS " if c else "FAIL ") + n + ("" if c else "  -> " + str(d)[:200]))
def ip(n): return {"X-Forwarded-For": "10.9.%d.%d" % (n // 250, n % 250)}
def req(path, body=None, jar=None, n=0):
    h = dict(ip(n)); data = None
    if body is not None: h["Content-Type"] = "application/json"; data = json.dumps(body).encode()
    r = urllib.request.Request(BASE + path, data=data, headers=h, method="POST" if data else "GET")
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar)) if jar is not None else urllib.request.build_opener()
    try:
        with op.open(r, timeout=15) as x: return x.status, json.loads(x.read() or b"{}")
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b"{}")
def tok(over=None, key="key.pem", kid="k1", alg="RS256", drop=()):
    now = int(time.time())
    c = {"iss": "https://securetoken.google.com/" + PID, "aud": PID, "auth_time": now - 5, "user_id": "u1", "sub": "u1",
         "iat": now - 5, "exp": now + 3600, "phone_number": "+919876543210", "firebase": {"sign_in_provider": "phone"}}
    c.update(over or {})
    for k in drop: c.pop(k, None)
    return subprocess.check_output(["php", os.path.dirname(os.path.abspath(__file__)) + "/mint_token.php", D + "/" + key, kid, json.dumps(c), alg]).decode()

def otp(on): json.dump({"on": on, "apiKey": "AIzaSyTESTKEY_abcdefghijklmnopqrstu", "authDomain": PID + ".firebaseapp.com", "projectId": PID}, open(DATA + "/otp.json", "w"))

# visitor cookie made while OTP is off
otp(False)
old = http.cookiejar.CookieJar()
s, _ = req("/catalogue/api.php?a=identify", {"cc": "91", "phone": "9876500000"}, old, 1)
check("OTP off: phone-only identify still works", s == 200)
otp(True)
s, d = req("/catalogue/api.php?a=cat&slug=remote-control-toys", jar=old, n=1)
check("OTP on: old unverified visitor must verify again", d.get("locked") is True, d)
s, d = req("/catalogue/api.php?a=identify", {"cc": "91", "phone": "9876543210"}, n=2)
check("OTP on: phone number without code is refused", s == 422, (s, d))

bad = {
    "wrong project (aud)": tok({"aud": "other-project"}),
    "wrong issuer": tok({"iss": "https://securetoken.google.com/other-project"}),
    "expired token": tok({"exp": int(time.time()) - 10}),
    "code entered over 15 min ago": tok({"auth_time": int(time.time()) - 1200}),
    "issued in the future": tok({"iat": int(time.time()) + 3600}),
    "no subject": tok(drop=("sub",)),
    "no phone number": tok(drop=("phone_number",)),
    "unsupported country (+1)": tok({"phone_number": "+12025550100"}),
    "invalid Indian number": tok({"phone_number": "+911234567890"}),
    "signed with another key": tok(key="evil.pem"),
    "unknown key id": tok(kid="nope"),
    "alg none": tok(alg="none"),
    "HS256 header": tok(alg="HS256"),
    "garbage": "abc.def.ghi",
}
t = tok(); h, c, sg = t.split(".")
import base64
pl = json.loads(base64.urlsafe_b64decode(c + "==")); pl["phone_number"] = "+919999999999"
bad["payload changed after signing"] = h + "." + base64.urlsafe_b64encode(json.dumps(pl).encode()).decode().rstrip("=") + "." + sg
for i, (name, jwt) in enumerate(bad.items()):
    s, d = req("/catalogue/api.php?a=identify", {"idToken": jwt}, n=10 + i)
    check("Rejected: " + name, s == 422, (s, d))

jar = http.cookiejar.CookieJar()
s, d = req("/catalogue/api.php?a=order", {"items": [{"id": "d001", "qty": 1}], "name": "A", "cc": "91", "phone": "9876543210"}, jar, 40)
check("OTP on: order without verified number gets 401", s == 401 and d.get("verify"), (s, d))
s, d = req("/catalogue/api.php?a=identify", {"idToken": tok(), "cc": "91", "phone": "9000000000"}, jar, 41)
check("Valid token accepted; number taken from token, not form", s == 200 and d.get("phone") == "+919876543210", (s, d))
s, d = req("/catalogue/api.php?a=cat&slug=remote-control-toys", jar=jar, n=41)
check("Verified visitor sees gated catalogue", d.get("locked") is False and len(d.get("items", [])) > 0, d)
s, d = req("/catalogue/api.php?a=order", {"items": [{"id": "d001", "qty": 1}], "name": "A", "cc": "91", "phone": "9000000000"}, jar, 41)
orders = json.load(open(DATA + "/orders.json"))
check("Verified visitor can order; order has the verified number", s == 200 and orders[0]["phone"] == "+919876543210", (s, d))
s, d = req("/catalogue/api.php?a=identify", {"idToken": tok({"phone_number": "+9779812345678"})}, n=42)
check("Nepal number accepted", s == 200 and d.get("phone") == "+9779812345678", (s, d))

page = urllib.request.urlopen(BASE + "/catalogue/").read().decode()
hdr = urllib.request.urlopen(BASE + "/catalogue/").headers["Content-Security-Policy"]
check("Page sends Firebase config to the browser when on", '"projectId":"sovamart-test"' in page)
check("CSP allows Google only when OTP is on", "https://www.gstatic.com" in hdr and "frame-src 'self' https://www.google.com" in hdr, hdr)
otp(False)
hdr = urllib.request.urlopen(BASE + "/catalogue/").headers["Content-Security-Policy"]
check("CSP stays strict when OTP is off", "gstatic" not in hdr and "unsafe-inline" not in hdr, hdr)
s, d = req("/catalogue/api.php?a=identify", {"idToken": tok()}, n=43)
check("OTP off: token alone is not enough (needs phone)", s == 422, (s, d))
print("\n%d/%d passed" % (sum(res), len(res))); sys.exit(0 if all(res) else 1)
