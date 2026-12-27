"""
End-to-end API test for the Sova Mart backend.
Run against a local dev server with a fresh database:
    php -S 127.0.0.1:8800 -t . dev/router.php
    python3 dev/api_test.py http://127.0.0.1:8800 owner@test.local 'TestPass1234'
"""
import base64, gzip, hashlib, hmac, http.cookiejar, io, json, struct, sys, time, urllib.error, urllib.request, uuid

BASE = sys.argv[1].rstrip("/") + "/api"
EMAIL, PASSWORD = sys.argv[2], sys.argv[3]
NEWPASS = "Owner#Secure2026"
passed = failed = 0


def check(name, cond, info=""):
    global passed, failed
    if cond:
        passed += 1
        print("  ✓", name)
    else:
        failed += 1
        print("  ✗", name, info)


class Client:
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.csrf = ""

    def req(self, method, path, body=None, files=None, form=None, csrf=True, raw=False):
        headers = {"Accept": "application/json"}
        data = None
        if files is not None or form is not None:
            b = uuid.uuid4().hex
            parts = []
            for k, v in (form or {}).items():
                parts.append(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
            for field, (fname, content, ctype) in (files or {}).items():
                parts.append(f'--{b}\r\nContent-Disposition: form-data; name="{field}"; filename="{fname}"\r\nContent-Type: {ctype}\r\n\r\n'.encode() + content + b"\r\n")
            data = b"".join(parts) + f"--{b}--\r\n".encode()
            headers["Content-Type"] = f"multipart/form-data; boundary={b}"
        elif body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        if method != "GET" and csrf:
            headers["X-CSRF-Token"] = self.csrf
        r = urllib.request.Request(BASE + path, data=data, method=method, headers=headers)
        try:
            res = self.op.open(r)
            status, payload = res.status, res.read()
        except urllib.error.HTTPError as e:
            status, payload = e.code, e.read()
        if raw:
            return status, payload
        try:
            return status, json.loads(payload or b"null")
        except ValueError:
            return status, payload.decode(errors="replace")


def png_bytes(w=64, h=48, color=(220, 60, 90)):
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", __import__("zlib").crc32(t + d) & 0xFFFFFFFF)
    rows = b"".join(b"\x00" + bytes(color) * w for _ in range(h))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", __import__("zlib").compress(rows)) + chunk(b"IEND", b"")


def totp(secret, offset=0):
    key = base64.b32decode(secret + "=" * (-len(secret) % 8))
    h = hmac.new(key, struct.pack(">Q", int(time.time()) // 30 + offset), hashlib.sha1).digest()
    o = h[19] & 15
    return str((struct.unpack(">I", h[o:o + 4])[0] & 0x7FFFFFFF) % 1000000).zfill(6)


used = set()


def fresh(secret):
    """A code not used yet: each one works once, and the previous and next ones are accepted too."""
    while True:
        for i in (0, 1, -1):
            c = totp(secret, i)
            if (secret, c) not in used:
                used.add((secret, c))
                return c
        time.sleep(2)


def store(c=None):
    return (c or Client()).req("GET", "/store")[1]


def login(c, email, pw, code=None):
    s, d = c.req("POST", "/auth/login", {"email": email, "password": pw, **({"code": code} if code else {})}, csrf=False)
    if s == 200 and d.get("ok"):
        s2, me = c.req("GET", "/auth/me")
        c.csrf = me.get("csrf", "")
        return me
    return d


A = Client()
print("== Authentication & security")
me = login(A, EMAIL, PASSWORD)
check("super admin can sign in", me.get("user", {}).get("email") == EMAIL, me)
s, d = A.req("GET", "/admin/products")
check("must change temporary password before using the panel", s == 403 and d.get("must_change_password"), d)
s, d = A.req("POST", "/auth/password", {"current": PASSWORD, "password": "weak"})
check("weak password rejected", s == 422, d)
s, d = A.req("POST", "/auth/password", {"current": PASSWORD, "password": NEWPASS})
check("password changed", s == 200, d)
s, d = A.req("GET", "/admin/products")
check("super admin must set up 2FA before using the panel", s == 403 and d.get("two_factor_setup"), d)
check("the same for pages without a permission", A.req("GET", "/admin/search?q=ab")[0] == 403 and A.req("GET", "/admin/settings")[0] == 403)
OWNER2FA = A.req("POST", "/auth/2fa/setup", {"password": NEWPASS})[1]["secret"]
s, d = A.req("POST", "/auth/2fa/enable", {"code": fresh(OWNER2FA), "secret": OWNER2FA, "password": NEWPASS})
check("super admin sets up 2FA and gets a recovery code", s == 200 and len(d.get("recovery_code", "")) == 19, d.get("error"))
RECOVERY = d["recovery_code"]
check("super admin cannot turn 2FA off", A.req("POST", "/auth/2fa/disable", {"password": NEWPASS})[0] == 422)
s, d = A.req("POST", "/admin/categories", {"name": "X"}, csrf=False)
check("state-changing request without CSRF token is rejected (419)", s == 419, d)
s, d = Client().req("GET", "/admin/products")
check("anonymous request to admin API is rejected (401)", s == 401, d)

print("== Categories & products")
s, cat = A.req("POST", "/admin/categories", {"name": "Test Gadgets", "emoji": "🔧", "color": "#e4f1ff"})
check("create category", s == 200 and cat.get("slug") == "test-gadgets", cat)
s, p = A.req("POST", "/admin/products", {"name": "Test Drone <b>X1</b>", "category_id": cat["id"], "purchase_price": 1000, "additional_expenses": 100, "mrp": 2499, "selling_price": 1999, "stock": 10, "min_stock": 3, "status": "published", "is_featured": True, "tags": "drone, gadget"})
check("create product with prices and opening stock", s == 200 and p.get("stock") == 10 and p["pricing"]["landed_cost"] == 1100, p)
check("pricing maths: profit 899, margin 45%, markup 81.7%", p["pricing"]["gross_profit"] == 899 and p["pricing"]["profit_margin"] == 45.0 and p["pricing"]["markup_percent"] == 81.7, p.get("pricing"))
pid = p["id"]
st = store()
sp = next((x for x in st["products"] if x["pid"] == pid), None)
check("new product appears on the public website", sp is not None)
check("purchase cost is never exposed publicly", sp and "purchase_price" not in sp and "additional_expenses" not in sp)
check("category navigation includes new category", any(c["id"] == "test-gadgets" for c in st["categories"]))
s, d = A.req("POST", "/admin/products", {"name": "Bad", "mrp": 100, "selling_price": 150})
check("selling price above MRP rejected", s == 422, d)
s, d = A.req("POST", "/admin/products", {"name": "Dup SKU", "sku": p["sku"]})
check("duplicate SKU rejected", s == 422, d)

s, up = A.req("PUT", f"/admin/products/{pid}", {"selling_price": 1799})
check("change price", s == 200 and up["selling_price"] == 1799, up)
sp = next(x for x in store()["products"] if x["pid"] == pid)
check("updated price shows on website immediately", sp["price"] == 1799, sp["price"])
s, full = A.req("GET", f"/admin/products/{pid}")
check("price history recorded", len(full["price_history"]) >= 2 and float(full["price_history"][0]["new_price"]) == 1799)
check("product activity history recorded", any("price" in a["action"] for a in full["activity"]))

s, prod = A.req("POST", f"/admin/products/{pid}/images", files={"files[]": ("drone.png", png_bytes(), "image/png")})
check("upload product image", s == 200 and len(prod["images"]) == 1, prod if s != 200 else "")
img_path = prod["images"][0]["path"]
sp = next(x for x in store()["products"] if x["pid"] == pid)
check("uploaded image shows on website", sp["images"] and sp["images"][0]["src"] == img_path)
s, prod2 = A.req("POST", f"/admin/products/{pid}/images", files={"files[]": ("two.png", png_bytes(color=(10, 200, 10)), "image/png")})
ids = [i["id"] for i in prod2["images"]]
s, prod3 = A.req("PUT", f"/admin/products/{pid}/images/order", {"ids": list(reversed(ids))})
check("reorder images sets new primary", prod3["images"][0]["id"] == ids[-1] and prod3["images"][0]["is_primary"] == 1, prod3.get("images"))
s, d = A.req("POST", f"/admin/products/{pid}/images", files={"files[]": ("evil.php.png", b"<?php echo 1; ?>", "image/png")})
check("non-image disguised as PNG rejected", s == 422, d)
s, d = A.req("POST", "/admin/media", files={"files[]": ("shell.php", b"<?php system($_GET[1]); ?>", "application/x-php")}, form={"folder": "general"})
check("PHP upload rejected", s == 422, d)

s, d = A.req("POST", f"/admin/products/{pid}/duplicate")
check("duplicate product (as draft)", s == 200 and d["status"] == "draft" and d["name"].endswith("(copy)"), d)
dup_id = d["id"]
s, d = A.req("POST", "/admin/products/bulk", {"ids": [dup_id], "action": "publish"})
check("bulk publish", s == 200 and d["updated"] == 1, d)
s, d = A.req("POST", "/admin/products/bulk", {"ids": [dup_id], "action": "delete"})
check("bulk delete", s == 200, d)
s, d = A.req("PUT", f"/admin/products/{pid}", {"status": "unpublished"})
check("disable product hides it from the website", not any(x["pid"] == pid for x in store()["products"]))
A.req("PUT", f"/admin/products/{pid}", {"status": "published"})

s, d = A.req("POST", "/admin/products/import", {"rows": [{"sku": "IMP-1", "name": "Imported Kite", "category": "Toys", "mrp": 300, "selling_price": 250, "stock": 4, "status": "published"}, {"sku": "", "name": ""}, {"name": "Bad price", "mrp": 10, "selling_price": 20}], "dry_run": True})
check("import dry run validates rows", s == 200 and d["created"] == 1 and len(d["errors"]) == 1, d)
s, d = A.req("POST", "/admin/products/import", {"rows": [{"sku": "IMP-1", "name": "Imported Kite", "category": "Toys", "mrp": 300, "selling_price": 250, "stock": 4, "status": "published"}]})
check("import creates product", s == 200 and d["created"] == 1, d)
s, d = A.req("POST", "/admin/products/import", {"rows": [{"sku": "IMP-1", "selling_price": 240}]})
check("re-import by SKU updates price", s == 200 and d["updated"] == 1 and any(x["sku"] == "IMP-1" and x["price"] == 240 for x in store()["products"]), d)
s, d = A.req("GET", "/admin/products/export")
check("export includes cost columns for super admin", s == 200 and "purchase_price" in d["columns"] and len(d["rows"]) >= 21)

print("== Pricing, offers & coupons")
s, d = A.req("POST", "/admin/pricing/bulk", {"scope": "category", "category_id": cat["id"], "mode": "percent", "value": 10, "field": "selling_price", "preview": True})
check("bulk price preview", s == 200 and d["changes"][0]["new"] == 1979, d)
s, d = A.req("POST", "/admin/pricing/bulk", {"scope": "category", "category_id": cat["id"], "mode": "discount_from_mrp", "value": 20, "field": "selling_price", "reason": "Festival pricing"})
check("festival pricing: MRP − 20%", s == 200 and next(x for x in store()["products"] if x["pid"] == pid)["price"] == 1999, d)
s, d = A.req("POST", "/admin/pricing/scheduled", {"product_ids": [pid], "new_price": 1500, "run_at": time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(time.time() + 2 + 19800))})
check("schedule a price change", s == 200 and d["scheduled"] == 1, d)
time.sleep(3)
A.req("POST", "/admin/system/scheduler")
check("scheduled price applied automatically", next(x for x in store()["products"] if x["pid"] == pid)["price"] == 1500)

s, off = A.req("POST", "/admin/offers", {"name": "Diwali Sale", "kind": "festival", "discount_type": "percent", "discount_value": 10, "scope": "category", "scope_ids": [cat["id"]], "badge_text": "Diwali", "banner_text": "Diwali sale!"})
check("create offer", s == 200, off)
st = store()
sp = next(x for x in st["products"] if x["pid"] == pid)
check("offer price visible on website (1500 − 10% = 1350)", sp["price"] == 1350 and sp["offer"]["badge"] == "Diwali", sp)
check("offer announcement published", any(o.get("banner") == "Diwali sale!" for o in st["offers"]))
A.req("PUT", f"/admin/offers/{off['id']}", {"is_active": False})
check("deactivated offer removed from website", next(x for x in store()["products"] if x["pid"] == pid)["price"] == 1500)
A.req("PUT", f"/admin/offers/{off['id']}", {"is_active": True})

s, cp = A.req("POST", "/admin/coupons", {"code": "welcome10", "discount_type": "percent", "discount_value": 10, "min_order": 500, "max_discount": 100})
check("create coupon (code upper-cased)", s == 200 and cp["code"] == "WELCOME10", cp)
P = Client()
s, d = P.req("POST", "/cart/price", {"items": [{"id": pid, "qty": 1}], "coupon": "WELCOME10"}, csrf=False)
check("server prices cart with coupon (1350 − 100 cap, free delivery)", s == 200 and d["subtotal"] == 1350 and d["discount"] == 100 and d["total"] == 1250, d)
s, d = P.req("POST", "/coupons/validate", {"code": "NOPE", "items": [{"id": pid, "qty": 1}]}, csrf=False)
check("invalid coupon rejected", s == 422, d)

s, noprice = A.req("POST", "/admin/products", {"name": "No Price Yet Toy", "sku": "NP-1", "category_id": 1, "status": "published", "selling_price": 0, "stock": 5})
check("product without a price can be published", s == 200, noprice)
s, d = P.req("POST", "/cart/price", {"items": [{"id": noprice.get("id"), "qty": 1}]}, csrf=False)
check("product without a price can't be ordered", s == 409 and "WhatsApp" in d.get("error", ""), d)
A.req("POST", "/admin/products/bulk", {"ids": [noprice.get("id")], "action": "draft"})

print("== Orders, stock & payments")
before_stock = next(x for x in store()["products"] if x["pid"] == pid)["stock"]
order_body = {"name": "Riya Sen", "phone": "9876543210", "email": "riya@example.com", "address": "12 Station Road", "city": "Dhupguri", "state": "West Bengal", "pincode": "735210", "payment": "UPI", "coupon": "WELCOME10", "items": [{"id": pid, "qty": 2, "price": 1}]}
s, o = P.req("POST", "/orders", order_body, csrf=False)
check("customer places order (prices from server, not browser)", s == 200 and o["subtotal"] == 2700 and o["total"] == 2600, o)
s, d = P.req("POST", "/orders", {**order_body, "items": [{"id": pid, "qty": 999}]}, csrf=False)
check("order exceeding stock rejected", s == 409, d)
s, d = P.req("POST", "/orders", {**order_body, "pincode": "12"}, csrf=False)
check("invalid pincode rejected", s == 422, d)
check("stock not deducted until confirmed", next(x for x in store()["products"] if x["pid"] == pid)["stock"] == before_stock)
s, lst = A.req("GET", "/admin/orders?q=" + o["order_no"])
oid = lst["items"][0]["id"]
check("order visible in admin", lst["total"] == 1 and lst["items"][0]["status"] == "new")
s, d = A.req("POST", f"/admin/orders/{oid}/status", {"status": "confirmed"})
check("confirm order", s == 200 and d["status"] == "confirmed", d)
check("stock deducted automatically on confirmation", next(x for x in store()["products"] if x["pid"] == pid)["stock"] == before_stock - 2)
s, d = A.req("POST", f"/admin/orders/{oid}/payments", {"method": "UPI", "amount": 2600})
check("UPI payment without transaction reference rejected", s == 422, d)
s, d = A.req("POST", f"/admin/orders/{oid}/payments", {"method": "UPI", "amount": 2600, "reference": "412345678901"})
check("record UPI payment with reference", s == 200, d)
s, od = A.req("GET", f"/admin/orders/{oid}")
check("order marked paid", od["payment_status"] == "paid" and float(od["paid"]) == 2600, od.get("payment_status"))
s, d = A.req("POST", f"/admin/orders/{oid}/notes", {"note": "Customer wants evening delivery"})
check("internal note added", s == 200)
s, d = A.req("POST", f"/admin/orders/{oid}/refund", {"amount": 500, "method": "UPI", "reason": "Damaged box", "password": "wrong"})
check("refund needs correct password", s == 422, d)
s, d = A.req("POST", f"/admin/orders/{oid}/refund", {"amount": 500, "method": "UPI", "reason": "Damaged box", "password": NEWPASS})
check("authorised partial refund", s == 200, d)
s, od = A.req("GET", f"/admin/orders/{oid}")
check("payment status partially refunded", od["payment_status"] == "partially_refunded")
for stt in ["processing", "packed", "shipped", "delivered"]:
    A.req("POST", f"/admin/orders/{oid}/status", {"status": stt})
s, od = A.req("GET", f"/admin/orders/{oid}")
check("order delivered with full status history", od["status"] == "delivered" and len(od["history"]) == 6, len(od["history"]))
s, d = A.req("POST", f"/admin/orders/{oid}/status", {"status": "returned", "note": "Customer return"})
check("returned order restores stock", s == 200 and next(x for x in store()["products"] if x["pid"] == pid)["stock"] == before_stock, d)
s, o2 = P.req("POST", "/orders", {**order_body, "coupon": None, "payment": "COD", "items": [{"id": pid, "qty": 1}]}, csrf=False)
s, l2 = A.req("GET", "/admin/orders?q=" + o2["order_no"]); oid2 = l2["items"][0]["id"]
A.req("POST", f"/admin/orders/{oid2}/status", {"status": "confirmed"})
A.req("POST", f"/admin/orders/{oid2}/status", {"status": "cancelled"})
check("cancelled order restores stock", next(x for x in store()["products"] if x["pid"] == pid)["stock"] == before_stock)
s, o3 = P.req("POST", "/orders", {**order_body, "coupon": None, "payment": "COD", "items": [{"id": pid, "qty": 1}]}, csrf=False)
s, l3 = A.req("GET", "/admin/orders?q=" + o3["order_no"]); oid3 = l3["items"][0]["id"]
for stt in ["confirmed", "delivered"]:
    A.req("POST", f"/admin/orders/{oid3}/status", {"status": stt})
s, od3 = A.req("GET", f"/admin/orders/{oid3}")
check("COD delivered order auto-records cash payment", od3["payment_status"] == "paid")

s, d = A.req("POST", "/admin/inventory/entries", {"type": "purchase", "reference": "BILL-77", "items": [{"product_id": pid, "qty": 5, "unit_cost": 950}], "update_cost": True})
check("purchase entry adds stock", s == 200 and d["lines"][0]["balance"] == before_stock - 1 + 5, d)
s, d = A.req("POST", "/admin/inventory/entries", {"type": "damaged", "items": [{"product_id": pid, "qty": 1}]})
check("damaged stock requires a note", s == 422, d)
s, d = A.req("POST", "/admin/inventory/entries", {"type": "damaged", "note": "Broken in transit", "items": [{"product_id": pid, "qty": 1}]})
check("damaged stock removed", s == 200 and d["lines"][0]["qty"] == -1, d)
s, d = A.req("POST", "/admin/inventory/audit", {"counts": [{"product_id": pid, "counted": 3}], "apply": True})
check("stock audit applies adjustment", s == 200 and next(x for x in store()["products"] if x["pid"] == pid)["stock"] == 3, d)
s, inv = A.req("GET", "/admin/inventory")
check("inventory valuation computed", s == 200 and inv["summary"]["value_cost"] > 0, inv.get("summary"))
s, mv = A.req("GET", f"/admin/inventory/movements?product_id={pid}")
check("movement history has every type", {"opening", "sale", "return", "cancel_restore", "purchase", "damaged", "adjustment"} <= {m["type"] for m in mv["items"]}, {m["type"] for m in mv["items"]})
s, fulp = A.req("GET", f"/admin/products/{pid}")
check("purchase entry updated cost price (with history)", fulp["purchase_price"] == 950, fulp.get("purchase_price"))

print("== Website settings, banners, SEO")
s, d = A.req("PUT", "/admin/settings/design", {"data": {"brand_color": "#123abc", "announcement": "Draft announcement"}})
check("save design as draft", s == 200 and not d["published"], d)
check("draft not visible to customers", store()["settings"]["design"]["brand_color"] != "#123abc")
s, prev = A.req("GET", "/store?preview=1")
check("admin preview shows draft", prev["settings"]["design"]["brand_color"] == "#123abc" and prev["preview"])
s, d = Client().req("GET", "/store?preview=1")
check("anonymous preview request gets published data", d["settings"]["design"]["brand_color"] != "#123abc")
s, d = A.req("POST", "/admin/settings/publish")
check("publish draft → website updated", "design" in d["published"] and store()["settings"]["design"]["announcement"] == "Draft announcement", d)
s, d = A.req("PUT", "/admin/settings/design", {"data": {"brand_color": "red"}, "publish": True})
check("invalid colour rejected", s == 422, d)
s, d = A.req("PUT", "/admin/settings/seo", {"data": {"ga4_id": "G-ABC123XYZ", "meta_pixel_id": "123456789"}, "publish": True})
check("analytics IDs saved", s == 200 and store()["settings"]["seo"]["ga4_id"] == "G-ABC123XYZ")
s, d = A.req("PUT", "/admin/settings/shipping", {"data": {"free_above": 999, "fee": 60}, "publish": True})
check("shipping settings change website totals", P.req("POST", "/cart/price", {"items": [{"id": pid, "qty": 1}]}, csrf=False)[1]["shipping"] == 0)
A.req("PUT", "/admin/settings/shipping", {"data": {"free_above": 499, "fee": 49}, "publish": True})
s, b = A.req("POST", "/admin/banners", {"placement": "hero", "title": "Mega Toy Sale", "subtitle": "Up to 50% off", "link_url": "shop.html", "button_text": "Shop", "bg_color": "#1f4fd1"})
check("create homepage slider banner", s == 200 and any(x["title"] == "Mega Toy Sale" for x in store()["banners"]), b)
s, d = A.req("POST", "/admin/banners", {"placement": "hero", "title": "x", "link_url": "javascript:alert(1)"})
check("javascript: links rejected", s == 422, d)
s, d = A.req("PUT", "/admin/settings/maintenance", {"data": {"enabled": True}, "publish": True})
check("maintenance mode hides store from customers", store().get("maintenance") is True)
check("admins still see the store in maintenance", A.req("GET", "/store")[1].get("products") is not None)
A.req("PUT", "/admin/settings/maintenance", {"data": {"enabled": False}, "publish": True})
s, sm = Client().req("GET", "/sitemap.xml", raw=True)
check("dynamic sitemap lists products", s == 200 and b"product.html?id=test-drone-b-x1-b" in sm, sm[:200])
s, rb = Client().req("GET", "/robots.txt", raw=True)
check("dynamic robots.txt", s == 200 and b"Sitemap:" in rb)

print("== Dashboard, reports, search, notifications")
s, dsh = A.req("GET", "/admin/dashboard")
c = dsh["cards"]
check("dashboard sales = confirmed/delivered orders only", c["total_sales"] == float(od3["total"]), c["total_sales"])
check("dashboard counts", c["total_products"] >= 21 and c["completed_orders"] == 1 and c["total_customers"] == 1, c)
for rng in ["daily", "weekly", "monthly", "yearly"]:
    s, ch = A.req("GET", "/admin/dashboard/chart?range=" + rng)
    check(f"sales chart ({rng})", s == 200 and len(ch["points"]) in (30, 12, 5), s)
s, rl = A.req("GET", "/admin/reports")
for r in rl:
    s, d = A.req("GET", f"/admin/reports/{r['key']}?from=2020-01-01&to=2030-12-31")
    check(f"report: {r['title']}", s == 200 and "rows" in d, d if s != 200 else "")
s, d = A.req("GET", "/admin/search?q=drone")
check("global search finds product", any(x["type"] == "Product" for x in d), d)
s, d = A.req("GET", "/admin/search?q=" + o["order_no"])
check("global search finds order", any(x["type"] == "Order" for x in d))
s, n = A.req("GET", "/admin/notifications")
check("notification centre has new-order and low-stock alerts", any(x["type"] == "order" for x in n["items"]) and any(x["type"] == "stock" for x in n["items"]), [x["type"] for x in n["items"]])
s, v = P.req("POST", "/visit", {"vid": "visitor-abc-123456"}, csrf=False)
P.req("POST", "/visit", {"vid": "visitor-abc-123456"}, csrf=False)
check("visitor counted once per day", A.req("GET", "/admin/dashboard")[1]["cards"]["visitors_today"] == 1)

check("health does not show the version", "version" not in Client().req("GET", "/health")[1])

print("== Roles & permissions")
roles = {r["slug"]: r["id"] for r in A.req("GET", "/admin/roles")[1]["roles"]}
for slug, email in [("product_manager", "pm@test.local"), ("order_manager", "om@test.local"), ("content_manager", "cm@test.local"), ("accountant", "acc@test.local")]:
    s, d = A.req("POST", "/admin/users", {"name": slug, "email": email, "role_id": roles[slug], "password": "TempPass1234"})
    check(f"create {slug}", s == 200, d)


def as_role(email):
    c = Client()
    login(c, email, "TempPass1234")
    c.req("POST", "/auth/password", {"current": "TempPass1234", "password": "RolePass9876"})
    login(c, email, "RolePass9876")
    return c


PM, OM, CM, AC = as_role("pm@test.local"), as_role("om@test.local"), as_role("cm@test.local"), as_role("acc@test.local")
check("product manager can edit prices", PM.req("PUT", f"/admin/products/{pid}", {"selling_price": 1600})[0] == 200)
check("product manager cannot see orders", PM.req("GET", "/admin/orders")[0] == 403)
check("product manager cannot change stock directly", PM.req("PUT", f"/admin/products/{pid}", {"stock": 50})[0] == 403)
s, d = OM.req("GET", f"/admin/products/{pid}")
check("order manager cannot see purchase costs", s == 200 and "purchase_price" not in d and "gross_profit" not in d["pricing"], list(d.keys())[:5])
check("order manager cannot change prices", OM.req("PUT", f"/admin/products/{pid}", {"selling_price": 1})[0] == 403)
check("order manager sees customer phone", OM.req("GET", f"/admin/orders/{oid}")[1]["phone"] == "9876543210")
check("content manager cannot see customers", CM.req("GET", "/admin/customers")[0] == 403)
check("content manager can edit website design", CM.req("PUT", "/admin/settings/design", {"data": {"footer_text": "Hello"}, "publish": True})[0] == 200)
check("content manager cannot edit payment settings", CM.req("PUT", "/admin/settings/payment", {"data": {"cod_enabled": False}})[0] == 403)
check("accountant cannot find a customer by hidden phone", not AC.req("GET", "/admin/orders?q=98765")[1]["items"] and not AC.req("GET", "/admin/customers?q=98765")[1]["items"]
      and not any(x["type"] in ("Order", "Customer") for x in AC.req("GET", "/admin/search?q=98765")[1]))
check("order manager can search by phone", len(OM.req("GET", "/admin/orders?q=98765")[1]["items"]) > 0)
check("drafts are shown only to those who edit the section", AC.req("GET", "/admin/settings")[1]["editable"] == ["shipping", "payment"])
s, d = AC.req("GET", f"/admin/orders/{oid}")
check("accountant sees masked customer contact", s == 200 and "*" in d["phone"] and d.get("pii_hidden"), d.get("phone"))
check("accountant can view profit report", AC.req("GET", "/admin/reports/profit")[0] == 200)
check("accountant cannot manage users", AC.req("GET", "/admin/users")[0] == 403)
UNSAFE = 'x.png"><script>alert(1)</script>'
for section, key in [("design", "favicon"), ("design", "logo"), ("seo", "og_image")]:
    check(f"unsafe {key} rejected", CM.req("PUT", f"/admin/settings/{section}", {"data": {key: UNSAFE}, "publish": True})[0] == 422)
check("normal favicon accepted", CM.req("PUT", "/admin/settings/design", {"data": {"favicon": "assets/img/brand/sova-logo.png"}, "publish": True})[0] == 200)
s, d = A.req("POST", "/admin/roles", {"name": "Team Lead", "permissions": ["users.manage", "dashboard.view", "products.view"]})
lead = d["id"]
A.req("POST", "/admin/users", {"name": "lead", "email": "lead@test.local", "role_id": lead, "password": "TempPass1234"})
TL = as_role("lead@test.local")
me_id, lead_id = A.req("GET", "/auth/me")[1]["user"]["id"], TL.req("GET", "/auth/me")[1]["user"]["id"]
new = {"name": "n", "email": "n@test.local", "password": "TempPass1234"}
check("team lead cannot create a super admin", TL.req("POST", "/admin/users", {**new, "role_id": roles["super_admin"]})[0] == 403)
check("team lead cannot become super admin", TL.req("PUT", f"/admin/users/{lead_id}", {"role_id": roles["super_admin"]})[0] == 403)
check("team lead cannot reset a super admin's password", TL.req("PUT", f"/admin/users/{me_id}", {"password": "TempPass1234"})[0] == 403)
check("team lead cannot delete a super admin", TL.req("DELETE", f"/admin/users/{me_id}")[0] == 403)
check("team lead cannot add rights to own role", TL.req("PUT", f"/admin/roles/{lead}", {"permissions": ["users.manage", "system.manage"]})[0] == 403)
check("team lead cannot make a stronger role", TL.req("POST", "/admin/roles", {"name": "S", "permissions": ["system.manage"]})[0] == 403)
s, d = TL.req("POST", "/admin/roles", {"name": "Viewer", "permissions": ["products.view"]})
check("team lead can make a role within own rights", s == 200, d)
check("team lead can add an admin within own rights", TL.req("POST", "/admin/users", {**new, "role_id": d["id"]})[0] == 200)
s, d = A.req("POST", "/admin/roles", {"name": "Stock Checker", "permissions": ["inventory.view", "dashboard.view", "bogus.perm"]})
check("custom role created (unknown permissions dropped)", s == 200)
super_id = A.req("GET", "/auth/me")[1]["user"]["id"]
s, d = A.req("PUT", f"/admin/users/{super_id}", {"status": "disabled"})
check("cannot disable own / last super admin", s == 409, d)

print("== Audit log, 2FA, rate limiting")
s, au = A.req("GET", "/admin/audit?action=product.price")
check("audit log records who changed prices", au["total"] >= 2 and any(a["admin_name"] == "product_manager" for a in au["items"]), [a["admin_name"] for a in au["items"]][:5])
s, au = A.req("GET", "/admin/audit?action=product.delete")
check("audit log records product deletion", au["total"] >= 1)
s, au = A.req("GET", "/admin/audit?action=stock")
check("audit log records stock updates", au["total"] >= 3)
s, au = A.req("GET", "/admin/audit?action=settings")
check("audit log records website setting changes", au["total"] >= 3)
check("2FA setup needs the password", PM.req("POST", "/auth/2fa/setup")[0] == 422 and PM.req("POST", "/auth/2fa/setup", {"password": "wrong"})[0] == 422)
s, d = PM.req("POST", "/auth/2fa/setup", {"password": "RolePass9876"})
secret = d["secret"]
check("2FA cannot be turned on without the password", PM.req("POST", "/auth/2fa/enable", {"code": totp(secret), "secret": secret})[0] == 422)
s2, d2 = PM.req("POST", "/auth/2fa/enable", {"code": fresh(secret), "secret": secret, "password": "RolePass9876"})
check("enable two-factor sign-in", s2 == 200, d2)
X = Client()
PM.req("POST", "/auth/2fa/setup", {"password": "RolePass9876"})
s, d = X.req("POST", "/auth/login", {"email": "pm@test.local", "password": "RolePass9876"}, csrf=False)
check("starting setup again leaves 2FA on", d.get("two_factor_required") is True, d)
check("login asks for 2FA code", d.get("two_factor_required") is True, d)
CODE = fresh(secret)
check("login with correct 2FA code succeeds", login(X, "pm@test.local", "RolePass9876", CODE).get("user", {}).get("email") == "pm@test.local")
s, d = Client().req("POST", "/auth/login", {"email": "pm@test.local", "password": "RolePass9876", "code": CODE}, csrf=False)
check("a 2FA code works only once", s == 401, d)
s, d = X.req("POST", "/auth/login", {"email": "pm@test.local", "password": "RolePass9876", "code": "000000"}, csrf=False)
check("wrong 2FA code rejected", s == 401, d)
B = Client()
codes = [B.req("POST", "/auth/login", {"email": "om@test.local", "password": "nope"}, csrf=False)[0] for _ in range(6)]
check("account locked after 5 failed sign-ins", codes[-1] == 429, codes)
s, la = A.req("GET", "/admin/login-activity")
check("failed logins monitored", la["failed_24h"] >= 5)

print("== Backups & system")
s, d = A.req("POST", "/admin/backups")
check("create backup", s == 200 and d["name"].endswith((".sql.gz", ".sql.gz.enc")), d)
bname = d["name"]
check("backup download needs the password", A.req("POST", "/admin/backups/download", {"name": bname, "password": "wrong"})[0] == 422)
s, raw = A.req("POST", "/admin/backups/download", {"name": bname, "password": NEWPASS}, raw=True)
sql = gzip.decompress(raw)
check("download backup (readable, signed)", s == 200 and b"-- END OF BACKUP" in sql and b"-- SIGNATURE" in sql)
s, d = A.req("POST", "/admin/roles", {"name": "Tech", "permissions": ["system.manage"]})
A.req("POST", "/admin/users", {"name": "tech", "email": "tech@test.local", "role_id": d["id"], "password": "TempPass1234"})
TC = as_role("tech@test.local")
check("system permission alone: can create, not download, restore or delete", TC.req("GET", "/admin/backups")[0] == 200
      and all(TC.req(m, p, b)[0] == 403 for m, p, b in [("POST", "/admin/backups/download", {"name": bname, "password": "RolePass9876"}),
              ("POST", "/admin/backups/restore", {"name": bname, "password": "RolePass9876"}), ("DELETE", "/admin/backups?name=" + bname, None)]))
bad = gzip.compress(sql.replace(b"-- END OF BACKUP", b"DELETE FROM orders;\n-- END OF BACKUP"))
s, d = A.req("POST", "/admin/backups/restore", files={"file": ("b.sql.gz", bad, "application/gzip")}, form={"password": NEWPASS})
check("changed backup file refused", s == 422, d)
s, d = A.req("POST", "/admin/backups/restore", files={"file": ("b.sql.gz", raw, "application/gzip")}, form={"password": NEWPASS})
check("own downloaded backup can be uploaded", s == 200, d)
A.req("PUT", f"/admin/products/{pid}", {"name": "Renamed after backup"})
s, d = A.req("POST", "/admin/backups/restore", {"name": bname, "password": NEWPASS})
check("restore backup", s == 200, d)
A2 = Client(); login(A2, EMAIL, NEWPASS, fresh(OWNER2FA))
check("data restored to backup state", A2.req("GET", f"/admin/products/{pid}")[1]["name"] != "Renamed after backup")
s, d = A2.req("GET", "/admin/system/health")
check("system health checks", s == 200 and all(c["ok"] for c in d["checks"] if c["name"] in ("Database", "PHP", "Uploads folder", "Storage folder")), [c for c in d["checks"] if not c["ok"]])
s, d = A2.req("POST", "/admin/backups/download", {"name": "../../api/config.php", "password": NEWPASS}, raw=True)
check("backup download blocks path traversal", s == 422)


print("== Repeated orders, coupon limit & payment status")
KEY = "test-" + "k" * 27
again = {**order_body, "coupon": None, "payment": "COD", "items": [{"id": pid, "qty": 1}]}
s, k1 = Client().req("POST", "/orders", {**again, "key": KEY}, csrf=False)
s2, k2 = Client().req("POST", "/orders", {**again, "key": KEY}, csrf=False)
check("the same order sent twice is saved once", s == 200 and s2 == 200 and k1 == k2, (k1, k2))
check("a badly formed key is refused", Client().req("POST", "/orders", {**again, "key": "short"}, csrf=False)[0] == 422)
kid = A2.req("GET", "/admin/orders?q=" + k1["order_no"])[1]["items"][0]["id"]
role = A2.req("POST", "/admin/roles", {"name": "Delivery", "permissions": ["orders.view", "orders.manage"]})[1]["id"]
A2.req("POST", "/admin/users", {"name": "del", "email": "del@test.local", "role_id": role, "password": "TempPass1234"})
OM = as_role("del@test.local")
for stt in ["confirmed", "shipped", "delivered"]:
    s, d = OM.req("POST", f"/admin/orders/{kid}/status", {"status": stt})
s, od = A2.req("GET", f"/admin/orders/{kid}")
check("delivered by staff without the payments right: cash stays pending", od["status"] == "delivered" and od["payment_status"] == "pending" and od["paid"] == 0, od.get("payment_status"))
total = float(od["total"])


def pay_status(path, amount):
    s, d = A2.req("POST", f"/admin/orders/{kid}/{path}", {"method": "CASH", "amount": amount, "reason": "test", "password": NEWPASS})
    return s, A2.req("GET", f"/admin/orders/{kid}")[1]["payment_status"]


check("part payment, then the rest", pay_status("payments", 100) == (200, "pending") and pay_status("payments", total - 100) == (200, "paid"))
check("part refund", pay_status("refund", 200) == (200, "partially_refunded"))
check("a small payment does not turn a refunded order to paid", pay_status("payments", 50) == (200, "partially_refunded"))
check("refund above what is left is refused", pay_status("refund", total - 149)[0] == 422)
check("full refund", pay_status("refund", total - 150) == (200, "refunded"))
check("payment after a full refund does not make it paid", pay_status("payments", 10) == (200, "partially_refunded"))

print("== Recovery code & password checks")
R = Client()
check("recovery code signs in", login(R, EMAIL, NEWPASS, RECOVERY.lower()).get("user", {}).get("two_factor_setup") is True)
check("then 2FA must be set up again", R.req("GET", "/admin/orders")[0] == 403)
sec = R.req("POST", "/auth/2fa/setup", {"password": NEWPASS})[1]["secret"]
s, d = R.req("POST", "/auth/2fa/enable", {"code": fresh(sec), "secret": sec, "password": NEWPASS})
check("new 2FA gives a new recovery code", s == 200 and d["recovery_code"] != RECOVERY)
check("old recovery code no longer works", Client().req("POST", "/auth/login", {"email": EMAIL, "password": NEWPASS, "code": RECOVERY}, csrf=False)[0] == 401)
codes = [R.req("POST", "/auth/password", {"current": "wrong", "password": "Another#Pass1"})[0] for _ in range(5)]
check("five wrong password checks end the session", codes == [422] * 4 + [401] and R.req("GET", "/auth/me")[0] == 401, codes)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
