---
name: website-planner
description: Plans a website before any code is written - business goals, target customers, sitemap, page sections, content, design direction (colours, fonts, style) and tech choices - and saves the plan as a Markdown file for approval. Use when the user asks to build, plan, redesign or start a new website, landing page or online store, e.g. "build a website", "plan the site", "make a homepage", "ওয়েবসাইট বানাও", "সাইটের প্ল্যান করো", "নতুন হোমপেজ".
---

# Website Planner

Plan first, code second. Never start writing site code until the user has approved a plan made with this skill.

## Language

Reply in the language the user writes in (Bengali or English). The saved plan uses the same language, with technical terms (HTML, SEO, CTA) left in English.

## Step 1 — Understand the business

Read what already exists first: `README.md`, any existing pages, brand files or earlier plans in `docs/`. Do not ask for anything already written there.

Then ask only for what is still missing, in **one** short message (at most 5 questions):

1. What the business sells or offers, and where it is located
2. Who the customers are (age, location, budget, language)
3. The main goal of the site: online orders, WhatsApp/phone enquiries, store visits, or brand awareness
4. Must-have features (cart and payment, WhatsApp button, Google Maps, Bengali/English toggle, etc.)
5. Any colours, logo, sites they like, or competitors

If the user says "you decide", choose sensible defaults, state them in the plan, and carry on.

## Step 2 — Sitemap

List every page with its single purpose. Keep it small: a small business needs 4-7 pages, not 15.

Typical online-store sitemap:
- Home
- Shop / All products (with categories)
- Product detail
- Cart and checkout (or "Order on WhatsApp" if there is no payment gateway)
- About us
- Contact (phone, WhatsApp, address, map, opening hours)
- Policies (shipping, returns, privacy)

## Step 3 — Sections for each page

For each page, list its sections top to bottom. For every section, write:
- **Purpose:** what it must make the visitor think or do
- **Content:** the real headline idea, items or images it needs
- **CTA:** the button or link, if any

The home page must answer in its first screen: what is sold, for whom, where, and what to do next.

## Step 4 — Design direction

- **Colours:** 1 primary, 1 accent and neutrals, with hex codes and the reason for each choice (tied to the products and audience)
- **Fonts:** one heading font and one body font from Google Fonts. If the site has Bengali text, choose a font with Bengali support (e.g. Hind Siliguri, Noto Sans Bengali, Baloo Da 2)
- **Style:** 3-5 words (e.g. "playful, warm, bright, trustworthy")
- **Imagery:** what photos or illustrations are needed and where they come from
- **Motion:** where animation or shader effects help (hero background, hover) and where they would get in the way

## Step 5 — Technical plan

Recommend the simplest stack that meets the goal, and say why:
- Static site (HTML/CSS/JS or Astro) for a brochure site or a catalogue that orders on WhatsApp
- Next.js or similar only when it needs logins, a cart with payments, or a CMS
- Shopify or WooCommerce when the owner wants to manage products and orders without a developer

Also cover: mobile-first layout, page speed, basic SEO (titles, meta descriptions, local business schema), Google Business Profile link, and analytics.

## Step 6 — Save and get approval

1. Write the plan to `docs/website-plan.md` using the structure in `templates/plan-template.md`.
2. Give the user a short summary in chat (no more than 10 lines) and the file path.
3. Ask for approval or changes. Update the file with each round of changes.
4. Only after approval, start building, page by page, starting with Home.

## Rules

- Do not invent facts about the business (prices, addresses, phone numbers, years in business, reviews). Leave a clear placeholder such as `[ফোন নম্বর]` / `[phone number]` instead.
- Keep copy short and specific; avoid generic AI phrases like "elevate your experience" or "unlock".
- Every page must work well on a phone first: most customers will visit from mobile.
