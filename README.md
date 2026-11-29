# Sova Mart

Online gift and toys store based in Dhupguri, West Bengal.

A fast, mobile-friendly storefront built with plain HTML, CSS and JavaScript. There's nothing to build or install, so it runs on any web host (Hostinger, GitHub Pages, Netlify and others).

## Features

- Home page with categories, bestsellers, new arrivals and offers
- Shop page with search, category filter, price filter, in-stock filter and sorting
- Product pages with discounts, stock status, quantity picker, Buy Now and related products
- Cart and wishlist, saved in the customer's browser
- Checkout with Cash on Delivery or UPI and an optional gift wrap. The order is sent to the store's WhatsApp with all details.
- About, Contact (sends to WhatsApp), and Shipping / Returns / Privacy / Terms pages
- Floating WhatsApp chat button

## Set up your store

1. **Your details:** edit `assets/js/config.js`. Add your WhatsApp number, phone, email, UPI ID, address and social links, and set the delivery fee and free-delivery limit.
2. **Your products:** edit `assets/js/products.js`. Each product is one block, and the instructions are at the top of the file.
3. **Product photos:** put images in `assets/img/` and set `image: "assets/img/your-photo.jpg"` on the product. Square photos work best. Products without a photo show an icon instead.
4. **Policies:** check the text in `policies.html` and change anything that doesn't match how you work.

## Preview locally

Open `index.html` in a browser, or run a small server:

```bash
python3 -m http.server 8000
```

Then visit http://localhost:8000.

## Pages

| File | Page |
| --- | --- |
| `index.html` | Home |
| `shop.html` | All products, category, search and wishlist (`?cat=`, `?q=`, `?wishlist=1`) |
| `product.html?id=…` | Product details |
| `cart.html` | Cart |
| `checkout.html` | Checkout |
| `order-success.html` | Order confirmation |
| `about.html`, `contact.html`, `policies.html` | Information pages |
