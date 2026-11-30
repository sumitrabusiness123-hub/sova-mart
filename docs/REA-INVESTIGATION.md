# REA investigation report – toymarche.com (reference site)

**Date:** 30 Nov 2026  **Target:** `https://www.toymarche.com/` (public storefront only)
**Purpose:** understand the feature set of an established Indian toy e-commerce site so Sova Mart can offer comparable functionality with its **own original code, branding, text and images**.

Nothing proprietary was copied: no theme code, images, product copy, logos or credentials. No security controls were bypassed and no admin area was accessed (none is public).

---

## 1. How the investigation was done

| Step | Tool | Outcome |
|---|---|---|
| 1 | REA `capture_browser_scenario` (launch mode) | **Failed** – REA could not start Chromium as root with its sandbox. Reported honestly; switched to connect mode. |
| 2 | Direct HTTPS fetch | **Blocked** by this cloud environment's network allow-list (proxy 403). `www.toymarche.com` and `toymarche.com` were added to the environment's allowed hosts with your approval. |
| 3 | Direct HTTPS fetch (retry) | Site answered **HTTP 403 "Verifying your connection…"** – a Cloudflare managed challenge for non-browser clients. Not bypassed. |
| 4 | Headless Chromium (normal browser) + REA connect mode over CDP | The page loaded normally in a real browser. REA tools then ran against that page. |
| 5 | REA `inspect_web_page` | DOM (6,817 nodes), accessibility tree (1,365 nodes), 108 scripts, 72 resources, console & workers. Evidence `ev_893ae472…` |
| 6 | REA `analyze_web_bundle` | 69 scripts statically analysed, endpoint candidates and chunk graph. Evidence `ev_e350e1d6…` (completeness: *partial* – see limits) |
| 7 | Playwright walk-through (same browser) | Collection page, product page, search, `/products.json` shape, login redirect, mobile (390 px) screenshots, computed fonts/colours. |

## 2. Verified findings (with evidence)

### Platform & technology
| Finding | Evidence |
|---|---|
| **Shopify** storefront | Assets served from `/cdn/shop/t/7/…`, `/checkouts/internal/preloads.js`, `web-pixels@…` script, Shopify `monorail-edge.shopifysvc.com` analytics endpoint, `/cart/update.js`, `/products.json` response shape (REA endpoints view; script inventory). |
| Third-party Shopify theme (family name probably "Halo") – **inferred** | Script names `halo-toolcart.js`, `halo-customer-login.js` (REA script inventory). The theme name is an inference from file names, not confirmed. |
| **Shopflo** checkout integration | `shopflo-script.js` and `api.shopflo.co/banksy/...merchant-configuration` endpoint candidate (REA `analyze_web_bundle`). |
| Predictive search | `predictive-search.js` (REA script inventory). |
| Geo/currency helpers | `jquery.currencies.min.js`; `ipinfo.io/json` endpoint candidate. |
| Customer login is hosted by Shopify (new customer accounts) | `/account/login` redirected to a `shopify.com` host (blocked by this environment's network, so the page itself was not inspected). |
| Fonts | Body "Maven Pro", headings "Nunito" (computed styles). |
| Colours | Mint announcement bar `rgb(133,200,182)`, dark text `#232323`, white background. |

### Navigation & layout (desktop)
- Header: **Shop By Category** (mega-menu), **Shop By Brands**, **Collector's Corner**, **Offers** on the left; centred logo; **Wish lists**, **My account**, **Search**, **Cart (count)** on the right.
- Scrolling announcement bar with a promo code.
- Footer columns: Shop by Category, Account (Orders, Order Status, Profile, Wishlist), Information (Gift Shop, FAQ, About Us, Reviews, Blog, Contact Form), Get in Touch (phone, email), Social (Facebook, Instagram, Pinterest, YouTube, LinkedIn, WhatsApp Channel), Policies (Terms of Service, Buyback & Sell, Returns & Refunds, Payment, Shipping, Privacy, Terms of Sale).
- Newsletter sign-up; trust badges ("Free delivery", "Quality materials", "Sustainable and reliable").

### Home page sections (accessibility tree)
Hero slider (multiple promo slides with "Shop Now") → Shop By Age → Shop By Category (8 categories, carousel) → New Arrivals → Shop By Discount → Crazy Combos → Shop By Brand → testimonials ("Loved By Kids, Trusted By Parents") → newsletter.

### Collection (listing) page
- Filters: **Categories, Age group, Availability, Brand, Price**, with a "Refined by / Clear all" summary.
- Sort options: Featured, Most relevant, Best selling, Alphabetically A–Z / Z–A, Price low→high / high→low, Date old→new / new→old.
- Default URL applied `filter.v.availability=1` (in-stock only).

### Product page
Breadcrumb · image gallery with thumbnails · "Sale" / "Sold Out" badges · MRP struck through + selling price · Availability · quantity stepper · live **Subtotal** · Add to cart / Sold Out · **Add to wishlist** · **back-in-stock email notification** · perks (Easy Returns, Genuine Products, COD Available) · tabs **Description / Shipping & Return** · Related products · Recently viewed products.

### Mobile (390 px)
Hamburger + search + logo + account + cart in the header, **fixed bottom navigation** (Home, Search, Collection, Account, Cart), stacked hero, two-column age tiles.

### Data model (public `products.json`)
Product: `id, title, handle, body_html, vendor (brand), product_type, tags, variants[], images[], options[]`. Variant: `sku, price, compare_at_price (MRP), available, grams, requires_shipping, taxable`. Age groups, categories and stock state are encoded as **tags** (e.g. `2-to-5-Years`, `Collectibles`, `In-Stock`).

## 3. Not verified / out of scope (clearly marked)

| Item | Status |
|---|---|
| Admin dashboard, order management, reports | **Not accessible** (Shopify admin is private). Sova Mart's admin is designed from the requirements, not from the reference site. |
| Checkout internals (Shopflo) & payment gateways | Not exercised – would require placing real orders. |
| Login / account pages | Redirect to a Shopify-hosted page that this environment cannot reach. |
| Database structure | Only the public product JSON shape was observed; the real database is Shopify's and is not visible. |
| Full route & endpoint list | REA reports `completeness: partial` (bounded alias analysis; string-built URLs unknown). Static candidates do not prove runtime use. |

## 4. Limitations reported by REA
- Observation starts when REA attaches; earlier network activity is not captured.
- 55 metadata and 13 resource records came from other origins and were excluded by origin policy.
- Source maps were not fetched; script sources were not retained (only inventory and static analysis).

## 5. How the findings shaped Sova Mart
Every verified storefront feature above has an original equivalent in Sova Mart (see `docs/REPORT.md` → feature matrix). Things the reference site gets from Shopify/apps (admin, checkout, inventory, reports, backups) were built from scratch because Sova Mart is self-hosted.
