# Sova Mart

Online gift and toys store based in Dhupguri, West Bengal.

This is Sova Mart's own shop software. It has a shop for customers and an admin panel for the owner, with no monthly platform fees. You own the code, the data and the customer list.

## What it does

**Shop (customers)**
- Home page with banner, category tiles, featured products and new arrivals
- Category pages and search, with sorting by price and newest
- Product pages with photo gallery, MRP and discount %, stock warnings, and an "Ask on WhatsApp" button
- Cart that works on any phone, with a sticky "View cart" bar
- Checkout with name, mobile, address and note fields; delivery charge, free-delivery limit and minimum order
- Payment: **UPI** (a "Pay with UPI app" button and a QR code for the exact amount, paid straight to your UPI ID with no gateway fees) or **cash on delivery / pay at shop**
- After ordering: a "Send order on WhatsApp" button that sends the full order to your WhatsApp
- Order status page and a "Track your order" page

**Admin panel (`/admin`, you)**
- Dashboard: new orders, today's orders, this month's sales, low-stock list
- Products: add, edit or delete products with several photos (resized automatically); price, MRP, stock (empty = unlimited), product code, featured, hide or show
- Bulk actions: hide or show, feature, set out of stock, move to category, delete
- Import and export products with Excel (CSV), so prices and stock can be changed in bulk
- Categories with tile pictures and display order
- Orders: filter by status, search, update status (New → Confirmed → Paid → Packed → Shipped → Delivered, or Cancelled; cancelling puts items back in stock), private notes, "Message customer on WhatsApp", printable bill, Excel export
- Settings: shop name, logo, brand colour, banner, phone, WhatsApp, address, UPI ID, delivery charges, minimum order, checkout options
- Staff logins, password change, and a one-click full backup

## Requirements

- PHP 8.1 or newer, with the PDO SQLite (or PDO MySQL) and GD extensions. Every Hostinger plan has these.
- Apache or LiteSpeed with `.htaccess` support (Hostinger has this).

## Put it on Hostinger (sovamart.in)

1. In hPanel open **Websites → sovamart.in → File Manager**, go to `public_html`, and upload all files from this repository. Alternatively, use **Advanced → GIT** to deploy this repository into `public_html`.
2. Open `https://sovamart.in/admin`. The first visit asks you to create the owner username and password.
3. Go to **Settings** and fill in WhatsApp, phone, address, UPI ID, logo and colour.
4. Add **Categories**, then **Products**, or import them from a CSV.
5. In hPanel, make sure **SSL** is on for sovamart.in so the shop runs on `https://`.

Without any configuration the shop keeps its data in one SQLite file at `data/sova.sqlite`. That folder is blocked from the web.

### Optional: use a MySQL database instead

1. hPanel → **Databases → MySQL Databases**: create a database and user.
2. Copy `config.sample.php` to `config.php`, set `'driver' => 'mysql'` and fill in name, user and password (host `127.0.0.1`).
3. Reload the site. Tables are created automatically.

## Run it on your computer

```bash
php -S localhost:8000 index.php
```

Then open http://localhost:8000 for the shop and http://localhost:8000/admin for the admin panel.

## Backups

- **Admin → Account → Download backup** saves all products, categories, orders and settings as one file.
- Product photos are in the `uploads/` folder. Download it from File Manager from time to time.
- With SQLite, the whole database is the single file `data/sova.sqlite`.

## Folder layout

| Path | What's inside |
| --- | --- |
| `index.php` | Entry point, sends each page to the shop or the admin |
| `app/store.php` | Shop pages, cart and checkout |
| `app/admin.php` | Admin panel |
| `app/helpers.php`, `app/db.php` | Settings, money formatting, image upload, database and tables |
| `app/views/` | Page templates (`store/` and `admin/`) |
| `assets/` | CSS, JavaScript, images, bundled QR code library (MIT licence) |
| `data/` | SQLite database (not in git, blocked from the web) |
| `uploads/` | Uploaded photos (not in git) |

## Security notes

- Passwords are stored hashed. Login is rate-limited (10 tries per 15 minutes) and every form is protected against cross-site requests.
- Prices are always recalculated on the server, so customers cannot change prices in their browser.
- Uploaded images are checked and re-saved, and scripts cannot run from `uploads/`.
- `app/`, `data/` and `config.php` cannot be opened from the web.
