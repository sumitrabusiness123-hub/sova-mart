# Sova Mart

Online gift and toys store based in Dhupguri, West Bengal — **www.sovamart.in**

The public website and the **Sova Mart Control Centre** (admin dashboard at `/admin/`) share one PHP API and one MySQL database. Every change made in the admin — products, prices, stock, images, categories, banners, offers, design, SEO — is live on the website as soon as it is saved.

## What's included

| Area | Highlights |
| --- | --- |
| Dashboard | Sales (total, today, month), orders, products, stock alerts, customers, visitors, inventory value; daily/weekly/monthly/yearly sales & profit chart; recent orders, top sellers, recently updated products |
| Products | Add/edit/duplicate/delete, draft/publish/unpublish, scheduled publishing, featured/bestseller/new, bulk actions, spreadsheet-style bulk edit, Excel/CSV import & export, full history |
| Media | Drag-and-drop uploads, automatic resizing & compression, thumbnails, folders, reorder product images, primary image, replace, video (MP4 or YouTube) |
| Pricing | Purchase cost, expenses, landed cost, MRP, selling price, discount, profit, margin, markup; percentage/markup/MRP-discount/rounding bulk updates with preview; scheduled price changes; price history |
| Categories | Unlimited categories and subcategories, images, emoji, colours, drag-to-reorder, menu visibility, SEO |
| Inventory | Opening stock, purchase entries, stock in/out, damaged, returns, adjustments, stock audit, valuation, movement history; automatic deduction on order confirmation and restore on cancel/return |
| Orders | 8-step status workflow, bulk status, invoices (print & PDF), payments with UTR references, password-authorised refunds, internal notes, WhatsApp link |
| Customers | Auto-created from orders, order history, total spend, block/unblock, export; contact details hidden from roles without permission |
| Website design | Logo, favicon, colours, font, announcement bar, menu links, footer, homepage section order, hero text, contact & WhatsApp, social links — draft → live preview (desktop/tablet/mobile) → publish |
| Banners | Homepage slider, promotional and shop banners with schedules |
| Offers & coupons | Festival, flash, campaign, category and product offers with start/end dates and badges; coupon codes with limits |
| Payments | COD / UPI / online gateway switches, UPI ID & QR, delivery charges, payment ledger and reconciliation |
| SEO & marketing | Site & product SEO, slugs, Open Graph image, live sitemap.xml & robots.txt, Google Analytics 4, Meta Pixel, Search Console verification |
| Reports | Daily/monthly/annual sales, product & category sales, profit, inventory, low stock, orders, customers, discounts, payments, stock movements — export to Excel, CSV, PDF |
| Team & security | Roles (Super Admin, Product, Inventory, Order, Content Manager, Accountant + custom) with per-permission control; Argon2id passwords; optional two-factor codes; CSRF protection; rate limiting & lockout; audit log of every change; login activity; error monitor; health checks; backups & restore; maintenance mode |

## Project layout

```
index.html, shop.html, product.html, …   Public website (reads /api/store)
assets/                                   Website CSS, JS and images
catalogue/                                Visual catalogue by price and type (reads /api/store, shares the cart)
admin/                                    Admin dashboard (single-page app)
api/index.php                             API entry point (all /api/* requests)
api/lib/                                  Core, auth & security, business logic, media, backups, installer
api/routes/                               Public and admin endpoints by module
api/migrations/                           Database schema (applied by the installer)
api/install.php, api/cron.php             Installer/upgrader and scheduled jobs
uploads/                                  Uploaded media (scripts can never run here)
storage/                                  Private cache & backups (never served)
docs/                                     Deployment, backup & admin guides
dev/                                      Local development router and automated tests (not deployed)
```

## Documentation

- [Deployment](docs/DEPLOYMENT.md): install on Hostinger, configure, upgrade, cron
- [Backup & recovery](docs/BACKUP-AND-RECOVERY.md)
- [Admin guide](docs/ADMIN-GUIDE.md): everyday tasks for the shop team

## Local development

Requires PHP 8.1+ (pdo_mysql, gd, fileinfo, zlib) and MySQL/MariaDB.

```bash
cp api/config.sample.php api/config.php        # fill in local DB details, set cookie_secure => false
php api/install.php --name="Your Name" --email=you@example.com
php -S 127.0.0.1:8800 -t . dev/router.php
```

Website: http://127.0.0.1:8800 · Admin: http://127.0.0.1:8800/admin/

Automated tests (fresh database):

```bash
python3 dev/api_test.py http://127.0.0.1:8800 you@example.com 'YourTempPassword1'
```


## Sova Studio — AI video editor & social publishing

The [`video-studio/`](video-studio/) folder contains **Sova Studio**, a self-hosted AI video editing and social media publishing platform for Sova Mart's product videos. It handles auto-editing, Bengali/Hindi/English subtitles and voice-over, reels/shorts resizing, and YouTube/Facebook/Instagram/TikTok publishing. It runs separately from the static website and is not part of the website deployment.
See [video-studio/README.md](video-studio/README.md) to get started (Windows: [installation guide](video-studio/docs/WINDOWS_INSTALL.md)).
