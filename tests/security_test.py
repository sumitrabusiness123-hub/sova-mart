"""Security + API regression tests for the SOVAMART site, run against a local `php -S` copy.
Each test uses its own X-Forwarded-For so rate-limit buckets don't interfere."""
import json, re, sys, threading, urllib.request, urllib.error, http.cookiejar, uuid

BASE = sys.argv[1]
DATA = sys.argv[2]
results = []

def req(path, method="GET", body=None, headers=None, jar=None, raw=None):
    h = {"X-Forwarded-For": "10.0.0.%d" % (abs(hash(threading.get_ident())) % 250)}
    h.update(headers or {})
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    if body is not None and "Content-Type" not in h: h["Content-Type"] = "application/json"
    r = urllib.request.Request(BASE + path, data=data, method=method, headers=h)
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar)) if jar is not None else urllib.request.build_opener()
    try:
        with opener.open(r, timeout=15) as resp: return resp.status, resp.read().decode(), dict(resp.headers)
    except urllib.error.HTTPError as e: return e.code, e.read().decode(), dict(e.headers)

def check(name, cond, detail=""):
    results.append((name, bool(cond), detail)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else "  -> " + str(detail)[:200]))

def ip(n): return {"X-Forwarded-For": "192.168.%d.%d" % (n // 250, n % 250)}

# --- CSRF / origin checks on JSON APIs
s, b, _ = req("/catalogue/api.php?a=identify", "POST", raw=b'{"cc":"91","phone":"9876543210"}', headers={"Content-Type": "text/plain", **ip(1)})
check("Cross-site text/plain POST to catalogue API is blocked", s == 403, (s, b))
s, b, _ = req("/catalogue/api.php?a=identify", "POST", {"cc": "91", "phone": "9876543210"}, headers={"Origin": "https://evil.example", **ip(2)})
check("POST with foreign Origin is blocked", s == 403, (s, b))
s, b, _ = req("/api.php", "POST", raw=b'{"name":"x","phone":"9876543210"}', headers={"Content-Type": "application/x-www-form-urlencoded", **ip(3)})
check("Cross-site form POST to enquiry API is blocked", s == 403, (s, b))
s, b, _ = req("/catalogue/api.php?a=identify", "POST", raw=b'not json', headers={"Content-Type": "application/json", **ip(4)})
check("Malformed JSON is rejected with 400", s == 400, (s, b))

# --- Phone gate enforced server-side
s, b, _ = req("/catalogue/api.php?a=cat&slug=remote-control-toys", headers=ip(5))
check("Gated catalogue returns no products without phone", s == 200 and json.loads(b).get("locked") and "items" not in json.loads(b), b[:120])
s, b, _ = req("/catalogue/api.php?a=search&q=rc", headers=ip(5))
check("Search does not leak gated products", s == 200 and json.loads(b)["total"] == 0, b[:120])
s, b, _ = req("/catalogue/api.php?a=products&ids=d018,d019", headers=ip(5))
check("Product lookup does not leak gated products", s == 200 and json.loads(b)["items"] == [], b[:120])
jar = http.cookiejar.CookieJar()
req("/catalogue/api.php?a=identify", "POST", {"cc": "91", "phone": "9876543210"}, jar=jar, headers=ip(6))
s, b, _ = req("/catalogue/api.php?a=cat&slug=remote-control-toys", jar=jar, headers=ip(6))
check("Gated catalogue opens after phone is given", s == 200 and len(json.loads(b).get("items", [])) > 0, b[:120])
forged = http.cookiejar.CookieJar()
c = http.cookiejar.Cookie(0, "sm_v", "eyJwaG9uZSI6IisxIn0.deadbeef", None, False, "127.0.0.1", False, False, "/", True, False, None, False, None, None, {})
forged.set_cookie(c)
s, b, _ = req("/catalogue/api.php?a=cat&slug=remote-control-toys", jar=forged, headers=ip(7))
check("Forged visitor cookie is rejected", json.loads(b).get("locked") is True, b[:120])

# --- Input validation
s, b, _ = req("/catalogue/api.php?a=identify", "POST", {"cc": "91", "phone": "12345"}, headers=ip(8))
check("Invalid phone rejected", s == 422, (s, b))
s, b, _ = req("/catalogue/api.php?a=identify", "POST", {"cc": "1", "phone": "2025550100"}, headers=ip(9))
check("Unsupported country code rejected", s == 422, (s, b))

# --- Orders: server-side prices, stock, quantities
s, b, _ = req("/catalogue/api.php?a=order", "POST", {"items": [{"id": "d001", "qty": 2, "price": 1}, {"id": "d011", "qty": 1}, {"id": "nope", "qty": 5}, {"id": "d002", "qty": -50}],
              "name": "Test", "cc": "91", "phone": "9876543210"}, headers=ip(10))
d = json.loads(b)
check("Order uses server prices (client price ignored)", s == 200 and d["lines"][0]["price"] == 99 and d["total"] == 99 * 2 + 59, b[:200])
check("Out-of-stock and unknown items are dropped, negative qty clamped to 1", s == 200 and len(d["lines"]) == 2 and d["lines"][1]["qty"] == 1, b[:200])
s, b, _ = req("/catalogue/api.php?a=order", "POST", {"items": [{"id": "d011", "qty": 1}], "name": "T", "cc": "91", "phone": "9876543210"}, headers=ip(11))
check("Order with only unavailable items is refused", s == 422, (s, b))
s, b, _ = req("/catalogue/api.php?a=order", "POST", {"items": [{"id": "d001", "qty": 1}], "name": "<script>alert(1)</script>", "cc": "91", "phone": "9876543210"}, headers=ip(12))
check("Order with HTML in name is accepted as text (escaped on output)", s == 200, (s, b))

# --- Concurrency: 25 orders in parallel are all saved
before = len(json.load(open(DATA + "/orders.json")))
errs = []
def place(i):
    s, b, _ = req("/catalogue/api.php?a=order", "POST", {"items": [{"id": "d001", "qty": 1}], "name": "C%d" % i, "cc": "91", "phone": "98765432%02d" % i}, headers=ip(100 + i))
    if s != 200: errs.append((s, b))
ts = [threading.Thread(target=place, args=(i,)) for i in range(25)]
[t.start() for t in ts]; [t.join() for t in ts]
after = len(json.load(open(DATA + "/orders.json")))
check("25 parallel orders: none lost", after - before == 25 and not errs, (after - before, errs[:2]))

# --- Rate limit per visitor
codes = [req("/catalogue/api.php?a=identify", "POST", {"cc": "91", "phone": "9876543210"}, headers=ip(200))[0] for _ in range(22)]
check("Catalogue API rate limit kicks in after 20 writes per visitor", codes[:20].count(200) == 20 and codes[-1] == 429, codes)

# --- Enquiry API
s, b, _ = req("/api.php", "POST", {"name": "Asha", "phone": "9876543210", "item": "Soft toys", "msg": "hi"}, headers=ip(201))
check("Enquiry with valid data saved", s == 200, (s, b))
s, b, _ = req("/api.php", "POST", {"name": "", "phone": "abc"}, headers=ip(202))
check("Enquiry with invalid data rejected", s == 422, (s, b))

# --- Admin: setup code required, lockout per visitor, CSRF
def admin_get(jar, extra=None):
    s, b, h = req("/admin/", jar=jar, headers=extra or {})
    m = re.search(r'name="csrf" value="([0-9a-f]+)"', b)
    return s, b, h, (m.group(1) if m else "")
def admin_post(jar, fields, extra=None):
    raw = urllib.parse.urlencode(fields).encode()
    return req("/admin/", "POST", raw=raw, jar=jar, headers={"Content-Type": "application/x-www-form-urlencoded", **(extra or {})})
import urllib.parse
aj = http.cookiejar.CookieJar()
s, b, h, tok = admin_get(aj, ip(210))
check("Admin page sends CSP and no-store", "script-src 'self'" in h.get("Content-Security-Policy", "") and "no-store" in h.get("Cache-Control", ""), h.get("Content-Security-Policy"))
s, b, _ = admin_post(aj, {"csrf": tok, "a": "setup", "code": "WRONG", "p": "abcdefghijk", "p2": "abcdefghijk"}, ip(210))
check("First-run setup without the setup code is refused", "Wrong setup code" in b, b[-300:])
code = re.search(r"code: (\w+)", open(DATA + "/setup-code.txt").read()).group(1)
s, b, _ = admin_post(aj, {"csrf": "bad", "a": "setup", "code": code, "p": "abcdefghijk", "p2": "abcdefghijk"}, ip(210))
check("Admin POST with wrong CSRF token is refused", s == 400, s)
s, b, _ = admin_post(aj, {"csrf": tok, "a": "setup", "code": code, "p": "correct-horse-battery", "p2": "correct-horse-battery"}, ip(210))
check("Setup with the right code works and logs in", "SOVAMART admin" in b and "Orders" in b, b[-200:])
s, b, _ = req("/admin/?tab=orders", jar=aj, headers=ip(210))
check("Order name with HTML is escaped in admin", "<script>alert(1)</script>" not in b and "&lt;script&gt;" in b)
# lockout per visitor
for i in range(5):
    j = http.cookiejar.CookieJar(); _, _, _, t = admin_get(j, ip(220)); admin_post(j, {"csrf": t, "a": "login", "p": "wrong%d" % i}, ip(220))
j = http.cookiejar.CookieJar(); _, _, _, t = admin_get(j, ip(220))
s, b, _ = admin_post(j, {"csrf": t, "a": "login", "p": "correct-horse-battery"}, ip(220))
check("Attacker is locked out after 5 wrong passwords", "Too many attempts" in b, b[-200:])
j = http.cookiejar.CookieJar(); _, _, _, t = admin_get(j, ip(221))
s, b, _ = admin_post(j, {"csrf": t, "a": "login", "p": "correct-horse-battery"}, ip(221))
check("Owner on another device can still log in (no global lockout)", "SOVAMART admin" in b and "Orders" in b, b[-200:])
s, b, _ = req("/admin/?tab=log", jar=j, headers=ip(221))
check("Audit log records failed and successful logins", "Failed login" in b and "Logged in" in b)
s, b, _ = req("/admin/?tab=orders", headers=ip(222))
check("Admin pages need login", "Admin login" in b and "SM-" not in b)
s, b, _ = req("/admin/?csv=orders", headers=ip(222))
check("Orders CSV needs login", "Order,Time" not in b and "Admin login" in b)
# password change logs out other sessions
_, b, _, t = admin_get(j, ip(221))
admin_post(j, {"csrf": t, "a": "pw", "old": "correct-horse-battery", "p": "new-secret-pass-1", "p2": "new-secret-pass-1"}, ip(221))
s, b, _ = req("/admin/?tab=orders", jar=aj, headers=ip(210))
check("Changing the password logs out other sessions", "Admin login" in b, b[-200:])

# trusted device: attacker rotates fake IPs and burns the shared limit; owner's browser (j) still logs in
owner = http.cookiejar.CookieJar(); _, _, _, t = admin_get(owner, ip(240))
admin_post(owner, {"csrf": t, "a": "login", "p": "new-secret-pass-1"}, ip(240))
check("Login sets a trusted-device cookie", any(c.name == "sm_td" for c in owner))
for i in range(32):
    x = http.cookiejar.CookieJar(); _, _, _, t = admin_get(x, ip(300 + i)); admin_post(x, {"csrf": t, "a": "login", "p": "guess%d" % i}, ip(300 + i))
x = http.cookiejar.CookieJar(); _, _, _, t = admin_get(x, ip(400))
s, b, _ = admin_post(x, {"csrf": t, "a": "login", "p": "new-secret-pass-1"}, ip(400))
check("Shared limit stops guessing from rotating IPs", "Too many attempts" in b, b[-200:])
td = [c for c in owner if c.name == "sm_td"][0]
dev = http.cookiejar.CookieJar(); dev.set_cookie(td); _, _, _, t = admin_get(dev, ip(401))
s, b, _ = admin_post(dev, {"csrf": t, "a": "login", "p": "new-secret-pass-1"}, ip(401))
check("Owner's trusted browser can still log in during an attack", "Orders" in b and "Too many" not in b, b[-200:])
fake = http.cookiejar.CookieJar(); fake.set_cookie(http.cookiejar.Cookie(0, "sm_td", "0"*64, None, False, "127.0.0.1", False, False, "/admin/", True, False, None, False, None, None, {}))
_, _, _, t = admin_get(fake, ip(402)); s, b, _ = admin_post(fake, {"csrf": t, "a": "login", "p": "new-secret-pass-1"}, ip(402))
check("Forged trusted-device cookie gets no bypass", "Too many attempts" in b, b[-200:])



# --- Image endpoint
for bad in ["../lib.php", "..%2Flib.php", "abc.webp", "0123456789abcdef.php"]:
    s, _, _ = req("/img.php?f=" + bad, headers=ip(230))
    check("img.php rejects %s" % bad, s == 404, s)

ok = sum(1 for r in results if r[1]); print("\n%d/%d passed" % (ok, len(results)))

sys.exit(0 if ok == len(results) else 1)
