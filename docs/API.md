# HTTP API

The storefront uses a small JSON API under `/api`.

The admin panel does not use these endpoints. It runs on Next.js server actions, which carry Next's own origin check and the per-permission checks in each action.

## Conventions

| Topic | Rule |
|---|---|
| **Base URL** | `SITE_URL`, for example `https://www.sovamart.in` |
| **Request format** | Bodies are JSON (`Content-Type: application/json`) |
| **Responses** | JSON. Errors are `{ "error": "message", "details"?: … }` with a 4xx/5xx status |
| **Authentication** | The `sm_session` cookie (HttpOnly, Secure in production, SameSite=Lax), set by login or registration. Without it you are a guest. |
| **CSRF** | Every non-GET request under `/api/` must send an `Origin` (or `Referer`) from the same host, or it gets **403**. Only `/api/webhooks/*` is exempt, because webhooks are verified by signature instead. |
| **Rate limits** | Counted per IP, and per mobile number where noted. Over the limit you get **429**. |
| **Money** | Integer **paise**. ₹120.00 is `12000`. |

### Price visibility

Every endpoint that returns prices computes them **on the server** for the current buyer:

- **Guests** see retail prices at most. If *Show prices to guests* is off, they see no prices.
- **Unapproved buyers** are treated like guests.
- **Approved buyers** see their own tier, group, customer and catalogue prices.

Cost price is never returned. No public endpoint returns wholesale prices or private-catalogue contents to anyone who may not see them.

## Authentication

### `POST /api/auth/otp`

Sends a one-time code by SMS (MSG91) or WhatsApp, whichever is configured.

**Body:**

```json
{ "mobile": "9800000001", "purpose": "REGISTER" | "LOGIN" | "RESET" | "CATALOGUE" }
```

**Response:** `{ ok, channel }`. If `OTP_DEV_ECHO=true` and no provider is configured, the response also includes `devCode` (development only).

**Errors:**

- **409** if you try to register a mobile number that is already registered.
- **429** when rate-limited: 20 requests per hour per IP, plus a per-mobile cooldown.

For LOGIN and RESET, the endpoint answers the same way whether or not the number exists, so it can't be used to discover accounts.

### `POST /api/auth/register`

**Body:**

```json
{
  "name": "…",
  "businessName": "…",
  "mobile": "…",
  "password": "…",
  "code": "123456",
  "type": "RETAILER|WHOLESALER|DISTRIBUTOR|RESELLER",
  "gstin": "…",
  "city": "…",
  "state": "…",
  "email": "…",
  "analyticsConsent": true
}
```

- `code` is required only when OTP delivery is configured.
- Creates the user and the customer record with status **PENDING**, or APPROVED if auto-approval is switched on in Settings.
- Logs the new user in.

**Errors:** 409 duplicate, 422 validation, 401 bad OTP. **Limit:** 10 requests per hour per IP.

### `POST /api/auth/login`

**Body:** `{ "mobile": "…", "password": "…" }` or `{ "mobile": "…", "code": "123456" }`

**Response:** `{ ok, redirect }`, where `redirect` is `/admin` for staff and `/account` for buyers.

**Errors:**

- **401** if the credentials are wrong.
- **403** if the account is disabled.
- **429** after 10 attempts per mobile, or 30 per IP, within 15 minutes.

Staff log in at `/admin/login` with email and password. That page uses a server action, not this endpoint.

### `POST /api/auth/logout`

Ends the session.

### `POST /api/auth/reset`

**Body:** `{ "mobile", "code", "password" }`

Resets the password using an OTP and signs out all of the user's existing sessions.

## Catalogue and products

### `GET /api/products?q=<text>`

SKU, barcode or name lookup, used by quick order. It returns only products the buyer may see, and **no prices**.

**Response:**

```json
{ "results": [ { "variantId", "sku", "name", "variant", "moq", "packSize" } ] }
```

### `POST /api/cart/quote`

Prices a cart for the current buyer.

**Body:**

```json
{ "lines": [ { "variantId": "…", "qty": 24, "catalogueId": "…" } ] }
```

**Response:**

```json
{
  "priced": true,
  "lines": [ { "variantId", "qty", "unitPrice", "listPrice", "mrp", "taxable", "tax", "total", "savings", "rule", "errors" } ],
  "subtotal": 0,
  "discountTotal": 0,
  "taxTotal": 0,
  "shippingFee": 0,
  "grandTotal": 0,
  "errors": []
}
```

- **Checks:** MOQ, MOA (minimum order amount), pack/carton/set multiples, stock and catalogue rules. Problems come back in `errors`.
- **When the buyer may not see prices:** `priced` is `false` and every money field is `0`.
- **Catalogue prices:** apply only when the buyer has access to that catalogue, so sending another buyer's `catalogueId` has no effect.

### `GET /api/catalogues/:id/pdf`

The catalogue as a PDF, priced for the current buyer. Returns **403** if the buyer has no access.

### `GET /api/catalogues/:id/qr?size=512&download=1`

A PNG QR code of the catalogue's share link.

### `POST /api/catalogues/:id/unlock`

**Body:** `{ "password": "…" }` for password catalogues, or `{ "mobile", "code" }` for OTP catalogues.

Sets a signed access cookie for that catalogue. An OTP unlock also records an enquiry, so sales can follow up.

**Errors:** **401** if the password or code is wrong; **429** after 8 password attempts per catalogue per IP in 15 minutes.

### `POST /api/wishlist`

**Body:** `{ "productId": "…" }`

Toggles the product on the wishlist and returns `{ on }`. Requires login.

### `POST /api/track`

Records buyer activity for analytics. It is recorded only with the buyer's consent, and silently ignored otherwise.

**Body:**

```json
{
  "type": "CATALOGUE_VIEW|PRODUCT_VIEW|…",
  "productId": "…",
  "catalogueId": "…",
  "variantId": "…",
  "durationSec": 0,
  "qty": 0,
  "meta": {}
}
```

### `POST /api/enquiries`

**Body:** `{ name, mobile, message, productId?, catalogueId?, website }`

`website` is a honeypot field and must be empty. **Limit:** 8 requests per hour per IP.

## Checkout and orders

### `POST /api/checkout`

**Body:**

```json
{
  "mode": "ORDER" | "QUOTE" | "WHATSAPP" | "DRAFT",
  "lines": [ { "variantId": "…", "qty": 24, "catalogueId": "…" } ],
  "contact": { "name", "businessName", "mobile", "whatsapp", "email", "gstin" },
  "address": { "line1", "line2", "city", "state", "pincode" },
  "saveAddress": true,
  "paymentMethod": "UPI|BANK|COD|CREDIT|GATEWAY",
  "notes": "…"
}
```

- Prices are recalculated on the server. Client prices are never trusted.
- Every rule is re-checked: MOQ, MOA, pack multiples, stock and catalogue access.
- For orders, stock is reserved.
- `DRAFT` requires login.
- `QUOTE` creates a quotation for staff to price and send back.
- `WHATSAPP` creates the order and returns a click-to-chat link containing the order summary.

**Response:** `{ number, token, whatsappLink? }`. The `token` opens `/order/<number>?t=<token>` without logging in, for example for guests.

**Errors:**

- **422** for rule violations, listed in `details`.
- **429** after 20 checkouts per 10 minutes per IP.

### `GET /api/orders/:number/document?type=quotation|proforma|invoice|challan&t=<token>`

The order's PDF document.

- Available to the order's buyer, to staff, or to anyone holding the token. Anyone else gets **404**.
- The invoice is available only after staff have issued it; before that the endpoint returns **409**.

### `POST /api/orders/:number/payment`

**Body:** `{ "reference": "UTR…", "amount": "1250.00", "t": "<token>" }`

The buyer submits a UPI or bank transfer reference. It is recorded as **pending** until staff confirm it under Payments.

**Errors:** 409 if the same reference was already submitted. **Limit:** 10 requests per hour.

### `POST /api/orders/:number/gateway`

Razorpay online payment. Only available when Razorpay is configured; otherwise it returns 503. The flow has two steps:

1. **Start:** send `{ "action": "start", "t": "<token>" }`.
   - The server creates a Razorpay order for the amount due.
   - It returns `{ key, orderId, amount, currency, name, description, prefill }` for Razorpay Checkout.
2. **Verify:** send `{ "action": "verify", "razorpay_order_id", "razorpay_payment_id", "razorpay_signature", "t" }`. The server:
   - checks the HMAC signature;
   - fetches the payment from Razorpay to confirm its amount and status;
   - records the payment idempotently, keyed by payment id.

### `POST /api/webhooks/razorpay`

Razorpay → server, for the `payment.captured` event.

- Verified with `X-Razorpay-Signature` and `RAZORPAY_WEBHOOK_SECRET`. An unsigned or wrongly signed request gets **401**.
- Records the payment even if the buyer closed the browser before verification finished.

## Other

| Endpoint | What it returns |
|---|---|
| `GET /api/health` | `{ status: "ok", db: "ok", time }`. Use it for uptime monitoring. |
| `GET /sitemap.xml` | Generated sitemap |
| `GET /robots.txt` | Generated robots file |
| `GET /media/<path>` | Locally stored uploads, when `STORAGE_DRIVER=local` |
| `GET /admin/reports/export?report=<key>&format=xlsx\|csv\|pdf&from=YYYY-MM-DD&to=YYYY-MM-DD` | A report download. Staff with `reports.view` only. |
| `GET /admin/settings/backup` | A gzipped JSON export of all data. Staff with `backup.run` only. |
