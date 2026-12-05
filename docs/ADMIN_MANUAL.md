# Admin manual

Staff sign in at **`/admin/login`** with their email address and password.

The menu shows only the sections the signed-in user's role allows. Every change in the panel is recorded in **Audit & errors** with who made it and when.

## Roles

| Role | Default access |
|---|---|
| Super Admin | Everything, including users, roles and backups. At least one active Super Admin always remains. |
| Admin | Everything except users/roles and backups. |
| Catalogue Manager | Products, import/export, catalogues, categories, website design, SEO. Can view inventory. |
| Sales Manager | All customers and approvals, pricing, orders, quotations, enquiries, WhatsApp, analytics, reports, resellers. |
| Sales Representative | **Only the customers assigned to them** and those customers' orders, quotations, enquiries and follow-ups. |
| Inventory Manager | Stock entries, transfers, warehouses, cost prices, and stock reports. |
| Accountant | Payments, ledgers, refunds, reconciliation, and financial reports. |
| Wholesale Customer / Reseller | Buyer accounts. They have no admin access. |

To change what a role can do, open **Users & roles → Role permissions**, tick or untick permissions, and click **Save**. The change applies on each user's next page load. **Reset to defaults** restores the table above.

Cost price and profit are visible only to roles with *See purchase price & profit*.

## Daily workflow

1. **Dashboard:** today's orders and sales, pending approvals, quotations awaiting reply, low stock, follow-ups due today, and recent buyer activity.
2. **Customers → Pending:**
   - Approve or reject new registrations. You can tick several and use **Approve selected**.
   - Approved buyers start seeing their tier's wholesale prices immediately.
   - When WhatsApp is configured, the buyer is notified.
3. **Orders:**
   - Filter by status (new, pending confirmation, accepted, processing, packed, dispatched, delivered, cancelled, returned) or payment status. Open an order to work on it.
   - **Edit items:** change quantities or add lines by SKU. Stock reservations are adjusted automatically.
   - **Update status:** **Accepted** reserves stock and can issue the GST invoice. **Dispatched** deducts stock. Add courier and tracking details and an optional WhatsApp notification.
   - **Documents:** quotation, proforma invoice, tax invoice and delivery challan, all as PDFs.
   - **Payments:** record a payment against the order, or confirm a buyer-submitted UTR.
4. **Quotations:**
   - Quote requests from the storefront arrive here.
   - Adjust prices and quantities, then **Send** (WhatsApp, or a click-to-chat link).
   - Mark as accepted or negotiating, and **Convert to order** when the buyer agrees.
   - Quotations past their validity date are marked expired automatically.
5. **Enquiries:** assign each enquiry to a rep and move it through new → contacted → converted or closed.

## Products

**Adding a product.** Go to **Products → New**. For each product, set:
- name, category and brand, HSN code and GST %;
- the five tier prices (retail, wholesale, distributor, dealer, reseller) and the purchase price;
- the MOQ and the pack rule: piece, pack of N, carton of N, or set;
- images (resized to WebP automatically) and stock alerts.

A tier price left at 0 falls back to wholesale, then to retail.

**Variants.** Add option names such as *Size* and *Colour* with their values. The variant grid creates one SKU per combination. Each variant has its own price adjustment, barcode and stock.

**Quantity slabs.** For example, `50+ = ₹75` and `100+ = ₹72`. A slab can apply to all tiers or to one tier only.

**Import and export.** Use **Products → Import / export**.
- **Export** downloads every product as Excel or CSV. It is the template for importing.
- **Import** matches rows by `sku`: existing products are updated, new SKUs are created. Errors are reported row by row, and the valid rows are still imported.
- The columns are:

  ```
  sku, name, description, category, subcategory, brand, manufacturer, barcode, hsn_code, gst_rate,
  purchase_price, retail_price, wholesale_price, distributor_price, dealer_price, reseller_price, discount_percent,
  moq, pack_type, pack_size, units_per_carton, min_stock_alert, stock, weight_grams, length_cm, width_cm, height_cm,
  shipping_info, video_url, status, featured, new_arrival, bestseller, image_urls, variant_options, price_slabs
  ```

- Prices are in rupees.
- `variant_options` looks like `Size:S|M|L;Colour:Red|Blue`.
- `price_slabs` looks like `50=75;WHOLESALE:100=72`.
- `image_urls` are separated by ` | `.
- Categories and brands that don't exist yet are created.

## Catalogues

There are 13 types: general, customer-specific, private, public, seasonal, festival, new arrival, discount, location, price-based, category-based, B2B only and B2C.

**Who can see it.** The visibility setting decides:

| Visibility | Who sees it |
|---|---|
| Public | Everyone. Prices follow each viewer's own access. |
| Password | Anyone with the password. Repeated wrong guesses are rate-limited. |
| OTP | Visitors who verify their mobile number by OTP. Each verification creates an enquiry for follow-up. Needs SMS or WhatsApp OTP configured. |
| Approved buyers | Logged-in, approved customers only. |
| Selected customers | Only the customers or groups added on the **Access** tab, or the customer it was made for. |
| Blocked | Nobody. Use this to take a catalogue offline without deleting it. |

**Products tab:**
- Add products individually or a whole category at once.
- Reorder products, and set a catalogue-specific price per product.
- A catalogue price applies only when it is lower than the buyer's own price.

**Details tab:** validity dates, catalogue discount %, minimum order value, MOQ override, layout (grid, list or magazine), cover image and SEO.

**Share tab:**
- the share link (**Regenerate** invalidates the old link);
- a QR code (PNG download);
- a PDF priced for the person downloading it;
- a WhatsApp share, either to a customer or as a link.

## Pricing

Pricing lives under **Wholesale pricing**.

- **Customer groups:** a discount % or group-specific product prices. A group can also move its members to a tier.
- **Customer-specific prices:** set them on the customer's **Pricing** tab.
- **Promotions:** a % off for products or categories between two dates.
- **Price simulator:** pick a product, a customer and a quantity to see the final price and which rule produced it.

Rules are applied in this order:
1. Customer price, then group price, then group discount.
2. Catalogue price or discount.
3. Quantity slab, if it is lower.
4. Promotion.
5. Retail discount, for retail buyers only.

## Customers (CRM)

Each customer's page has these tabs:
- **Profile:** type, price tier, group, GSTIN, credit limit, assigned rep.
- **Orders**.
- **Ledger:** orders, payments and the running balance.
- **Pricing**.
- **Activity:** catalogue and product views. Recorded only if the buyer consented; they can withdraw consent from their account.
- **Follow-ups:** schedule a call or visit. Due follow-ups appear on the dashboard and in Analytics.

Sales representatives see only their assigned customers.

## Inventory

- **Stock levels:** per variant and warehouse, showing on hand, reserved and available, plus valuation at purchase price.
- **Stock entry:** paste lines in the form `SKU qty [cost]` to record a purchase or opening stock, or use a negative quantity for an adjustment. The reason is required.
- **Transfer:** move stock between warehouses.
- **Ledger:** every stock movement (purchase, sale, reservation, return, adjustment, transfer) with who made it.

## Payments

- **Record a payment:** UPI, bank transfer, cash/COD, cheque, credit, or gateway, against an order or a customer.
- **Pending tab:** buyer-submitted UTRs waiting for you to approve or reject.
- **Refunds:** recorded as negative payments. Gateway refunds must also be issued in the Razorpay Dashboard.
- **Reconciliation:** tick payments as reconciled once they match the bank statement.
- **Outstanding:** amounts due by customer, with their credit limits.

## Reports

There are 18 reports:

| Area | Reports |
|---|---|
| Sales | daily sales, monthly sales, products, customers, catalogues, price tiers, salespeople |
| Orders | all orders, pending orders |
| Finance | GST summary, payments, outstanding, profit |
| Stock | stock, valuation, low stock |
| Other | customers, buyer activity |

Choose a date range, then download as **Excel, CSV or PDF**. Every download is audit-logged.

## Buyer analytics

- **Interested buyers:** ranked by recent views and cart activity.
- **Top viewed products and catalogues.**
- **Searches:** what buyers searched for, including searches with no results, which are good candidates for new products.
- **Follow-ups due.**

Only buyers who gave analytics consent are tracked.

## Resellers

Resellers have a code (for example `NEHA10`) and a margin.

- Their account has a reseller area with share links carrying their code.
- Orders arriving through those links are attributed to them.
- **Resellers** shows each reseller's orders and earned margin.

## WhatsApp

- **Status:** shows whether the Cloud API is configured. With the Cloud API, messages are sent automatically. Without it, every send button opens a pre-filled `wa.me` chat that you send yourself.
- **Templates:**
  - The order confirmation, status update, quotation and catalogue share messages, plus the storefront greeting and the support number.
  - Placeholders are filled in automatically: `{name}`, `{number}`, `{total}`, `{status}`, `{link}`, `{validUntil}` and `{catalogue}`.
  - **Send automatically** sends the order confirmation as soon as a buyer places an order. It needs the Cloud API. Status updates are sent when you tick **Notify** while changing an order’s status.
- **Test send:** sends a test message to check the configuration.
- **Activity:** WhatsApp clicks and WhatsApp orders in the last 30 days, plus recent sends.

## Website

**Website design:**
1. Edit the theme preset or colours, font, corner radius, logo, announcement bar, menu, hero, banners, homepage sections (show, hide, reorder, rename), promotions, testimonials, footer and social links.
2. **Save draft**, then turn on **Preview draft on site**. Only you see the draft, both on the real storefront and in the preview pane.
3. **Publish** makes it live. **Discard draft** goes back to the live version.

**Pages:** About, Contact, Terms, Privacy, Shipping, Returns and any other page, written in Markdown. Pages can be linked in the footer.

**SEO:**
- the site title, description and keywords;
- the social sharing image;
- the Google Search Console verification code;
- extra paths to hide from search engines.

The sitemap and robots.txt are generated automatically. Private catalogues are never indexed.

## Settings

| Section | What it holds |
|---|---|
| Business | Name, address, GSTIN, state (for CGST/SGST vs IGST), phone, WhatsApp number, UPI ID, bank details, invoice/order/quotation prefixes, and invoice terms. |
| Commerce | Minimum order value (MOA) and minimum total quantity; whether prices include GST; show retail prices to guests; allow guest orders; auto-approve registrations; shipping fee and free-shipping threshold; when stock is reserved and when it is deducted; backorders; quotation validity days; enabled payment methods; advance payment %. |
| Integrations | A read-only status of WhatsApp, SMS, Razorpay and storage. These are configured through server environment variables, never in the panel. |
| Backup | Download a JSON export (Super Admin). See [BACKUP.md](BACKUP.md). |

## Audit & errors

- **Audit log:** who did what and when — logins, price changes, approvals, status changes, exports, permission changes.
- **Error log:** application errors with their context, for troubleshooting.
