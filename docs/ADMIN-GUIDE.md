# Sova Mart admin guide

Sign in at **https://www.sovamart.in/admin/**. Everything you save is live on the website right away. The only exception is *Website design*, which you can preview before publishing.

## Everyday tasks

| I want to… | Go to |
| --- | --- |
| Add a product | **＋ Quick add → Add product**, fill in the tabs, **Save & publish**, then add photos on the *Images & video* tab |
| Change a price | Product → *Pricing* tab, or **Pricing → Price sheet** for many at once |
| Run a festival sale | **Offers & coupons → ＋ Offer / sale**: choose % off, categories or products, start and end dates and a badge. Prices change on the website automatically during those dates |
| Create a coupon | **Offers & coupons → ＋ Coupon** |
| Receive new stock | **Inventory → 📥 Purchase entry** (with the supplier bill number) |
| Record damaged stock | **Inventory → 💥 Damaged stock** |
| Count stock | **Inventory → Stock audit**: enter the counted quantities, preview, then apply |
| Process an order | **Orders** → open the order → *Mark as Confirmed* (this deducts stock) → Processing → Packed → Shipped (add the courier and tracking number in the note) → Delivered |
| Answer an order request | **Order requests** → open it → enter the missing prices → *Save prices* → *WhatsApp customer* → *Confirm* or *Cancel request*. Requests don't change stock or sales reports. To use this the first time, a Super Admin presses *Back up and turn on* |
| Record a UPI payment | Order → *Record payment*, then enter the 12-digit UTR from the customer's screenshot |
| Refund | Order → *Refund* (needs your password; recorded in the audit log) |
| Print an invoice | Order → *Print invoice* or *Invoice PDF* |
| Change banners | **Banners & sliders** |
| Change logo, colours, homepage | **Website design** → *Save draft* → *Live preview* → *Publish to website* |
| Put the site in maintenance | **System & backups → Maintenance mode** |
| See sales | **Reports**: choose a report and dates, then export to Excel, CSV or PDF |
| Add a staff member | **Users & roles → ＋ Add admin**: pick the narrowest role. They set their own password at first sign-in |

## Order statuses and stock

- **New order**: placed on the website. Stock is checked but **not** deducted yet.
- **Confirmed / Processing / Packed / Shipped / Delivered**: stock is deducted when the order first leaves *New*.
- **Cancelled** or **Returned**: stock is added back automatically.
- **Delivered** with Cash on Delivery: the cash payment is recorded automatically if you may record payments. Otherwise the order stays *Pending* until someone with that right records the cash (**Payments** lists these orders).

## Roles

| Role | Can do |
| --- | --- |
| Super Admin | Everything |
| Product Manager | Products, images, categories, pricing, offers |
| Inventory Manager | Stock entries, adjustments, audits, stock reports |
| Order Manager | Orders, customers (with contact details), notes |
| Content Manager | Website design, banners, SEO, media, offers |
| Accountant | Reports, profit, payments, reconciliation (customer contact details hidden) |

Edit any role's permissions, or create custom roles, under **Users & roles → Roles & permissions**.

## Tips

- Square product photos (at least 800×800) look best. They are compressed automatically.
- Fill in **purchase cost** and **additional expenses** for every product so profit reports are accurate. The 20 starting products have no cost yet.
- Download a backup every week (**System & backups**).
- A Super Admin must use two-factor sign-in: the panel asks to set it up at the next visit. Other admins can turn it on under **My profile & security**.
- When it is turned on, the panel shows a **recovery code** once. Write it on paper: if you lose your phone, it lets you sign in one time, and you then set up the new phone.
- Only a Super Admin can create or change Super Admins. Someone else with *Manage users* can handle only roles and people whose rights they have themselves.
- Five wrong passwords from one connection lock sign-in there for 15 minutes. Wrong passwords typed elsewhere do not lock a browser you have signed in with before.
- An order from a known phone number does not change the saved customer. Its name and address are saved when you confirm the order, so check them by phone first.
