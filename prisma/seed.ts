/* eslint-disable no-console */
// Seeds the first Super Admin, default warehouse, policy pages and (optionally) demo data.
// Usage: npm run db:seed   (reads SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD / SEED_DEMO_DATA from .env)
import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import sharp from "sharp";
import { PrismaClient, type PriceTier, type Prisma } from "@prisma/client";

const prisma = new PrismaClient();

function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  return new Promise((resolve, reject) =>
    crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, key) =>
      err ? reject(err) : resolve(["scrypt", 16384, salt.toString("base64"), key.toString("base64")].join("$"))));
}
const token = () => crypto.randomBytes(9).toString("base64url");
const rupees = (r: number) => Math.round(r * 100);

async function placeholderImage(label: string, hue: number): Promise<string> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},70%,62%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360},70%,42%)"/></linearGradient></defs>
    <rect width="800" height="800" fill="url(#g)"/><circle cx="620" cy="180" r="140" fill="rgba(255,255,255,.15)"/>
    <text x="60" y="700" font-family="DejaVu Sans, Arial" font-size="56" font-weight="700" fill="#fff">${label.replace(/&/g, "&amp;").slice(0, 20)}</text></svg>`;
  const buf = await sharp(Buffer.from(svg)).webp({ quality: 80 }).toBuffer();
  const rel = `demo/${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${hue}.webp`;
  const file = path.join(path.resolve(process.env.UPLOAD_DIR || "./uploads"), rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, buf);
  return `/media/${rel}`;
}

async function main() {
  const email = (process.env.SEED_ADMIN_EMAIL || "").toLowerCase().trim();
  const password = process.env.SEED_ADMIN_PASSWORD || "";
  if (!email || password.length < 8) throw new Error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (8+ chars) in .env");

  const admin = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { name: "Owner", email, passwordHash: await hashPassword(password), role: "SUPER_ADMIN" },
  });
  console.log(`✔ Super Admin: ${admin.email}`);

  const wh = await prisma.warehouse.upsert({ where: { code: "MAIN" }, update: {}, create: { name: "Main warehouse", code: "MAIN", isDefault: true, address: "Dhupguri, Jalpaiguri" } });

  const pages = [
    ["privacy-policy", "Privacy policy", "## What we collect\nWe collect the details you give us when you register or order (name, business name, mobile, WhatsApp, address, GSTIN).\n\n## Activity data\nWith your consent we record which catalogues and products you view so our sales team can help you. You can withdraw consent and delete this history from **My account → Profile** at any time.\n\n## Sharing\nWe never sell your data. We share delivery details only with courier partners.\n\n## Contact\nWrite to us on WhatsApp for any privacy request."],
    ["terms", "Terms & conditions", "## Orders\nOrders are confirmed only after acceptance by Sova Mart. Prices are subject to change until confirmation.\n\n## Wholesale accounts\nWholesale prices are for approved business buyers and must not be shared publicly.\n\n## Jurisdiction\nSubject to Jalpaiguri jurisdiction."],
    ["shipping-policy", "Shipping policy", "Orders are dispatched within 2–5 working days of confirmation and payment. Freight is charged at actuals unless stated otherwise. Transit time depends on your location and transporter."],
    ["returns-policy", "Returns & refunds", "Report damaged or wrong goods within 48 hours of delivery with photos/video of unboxing. Approved returns are refunded or replaced within 7 working days of receipt."],
  ];
  for (const [slug, title, content] of pages) await prisma.page.upsert({ where: { slug }, update: {}, create: { slug, title, content } });
  console.log("✔ Policy pages");

  if (process.env.SEED_DEMO_DATA !== "true") {
    console.log("Demo data skipped (SEED_DEMO_DATA is not true).");
    return;
  }
  if (await prisma.product.count()) {
    console.log("Products already exist – demo data skipped.");
    return;
  }
  console.log("… creating demo data");

  const cat = async (name: string, slug: string, sortOrder: number, parentId?: string) =>
    prisma.category.create({ data: { name, slug, sortOrder, parentId, image: await placeholderImage(name, (sortOrder * 47) % 360) } });
  const apparel = await cat("Apparel", "apparel", 1);
  const tshirts = await cat("T-Shirts", "t-shirts", 1, apparel.id);
  const toys = await cat("Toys", "toys", 2);
  const gifts = await cat("Gifts", "gifts", 3);
  const decor = await cat("Festive Decor", "festive-decor", 4);
  const stationery = await cat("Stationery", "stationery", 5);

  const brands = await Promise.all(["Sova Basics", "PlayJoy", "Utsav Crafts", "WriteRight"].map((name, i) =>
    prisma.brand.create({ data: { name, slug: name.toLowerCase().replace(/\s+/g, "-"), isFeatured: true, logo: null, createdAt: new Date(Date.now() - i) } })));

  type Demo = {
    name: string; sku: string; cat: string; sub?: string; brand: number; hsn: string; gst: number;
    retail: number; wholesale: number; distributor: number; dealer: number; reseller: number; purchase: number;
    moq: number; pack?: number; packType?: "PIECE" | "PACK" | "CARTON" | "SET"; flags?: string[]; options?: Record<string, string[]>;
    slabs?: [number, number][]; desc: string; stock: number;
  };
  const demo: Demo[] = [
    { name: "Cotton Round-Neck T-Shirt", sku: "TS-001", cat: apparel.id, sub: tshirts.id, brand: 0, hsn: "6109", gst: 5, retail: 199, wholesale: 120, distributor: 110, dealer: 115, reseller: 130, purchase: 80, moq: 10, flags: ["new", "best", "featured"],
      options: { Size: ["S", "M", "L", "XL"], Colour: ["Black", "White", "Navy"] }, slabs: [[10, 105], [50, 95], [100, 85]],
      desc: "180 GSM combed cotton, bio-washed, pre-shrunk. Ideal for retail and corporate bulk orders. Sizes S–XL.", stock: 60 },
    { name: "Polo T-Shirt Premium", sku: "TS-002", cat: apparel.id, sub: tshirts.id, brand: 0, hsn: "6105", gst: 5, retail: 449, wholesale: 290, distributor: 270, dealer: 280, reseller: 310, purchase: 210, moq: 12, flags: ["featured"],
      options: { Size: ["M", "L", "XL"], Colour: ["Maroon", "Bottle Green"] }, slabs: [[36, 275], [120, 255]], desc: "Pique cotton polo with ribbed collar.", stock: 40 },
    { name: "Plush Teddy Bear 30cm", sku: "TOY-101", cat: toys.id, brand: 1, hsn: "9503", gst: 12, retail: 599, wholesale: 340, distributor: 310, dealer: 325, reseller: 380, purchase: 250, moq: 6, pack: 6, packType: "PACK", flags: ["best", "new"],
      slabs: [[24, 320], [60, 300]], desc: "Super-soft plush teddy, child-safe stitching. Sold in packs of 6.", stock: 240 },
    { name: "Wooden Alphabet Puzzle", sku: "TOY-102", cat: toys.id, brand: 1, hsn: "9503", gst: 12, retail: 349, wholesale: 210, distributor: 190, dealer: 200, reseller: 230, purchase: 150, moq: 10, flags: ["new"], slabs: [[50, 195]],
      desc: "26-piece wooden alphabet board with non-toxic colours.", stock: 120 },
    { name: "Remote Control Racing Car", sku: "TOY-103", cat: toys.id, brand: 1, hsn: "9503", gst: 18, retail: 1299, wholesale: 820, distributor: 760, dealer: 790, reseller: 880, purchase: 640, moq: 4, pack: 4, packType: "CARTON", flags: ["featured"],
      desc: "2.4 GHz RC car with rechargeable battery. Carton of 4.", stock: 48 },
    { name: "Personalised Photo Mug", sku: "GFT-201", cat: gifts.id, brand: 2, hsn: "6912", gst: 12, retail: 299, wholesale: 150, distributor: 135, dealer: 140, reseller: 170, purchase: 95, moq: 12, flags: ["best"], slabs: [[48, 140], [144, 128]],
      desc: "11 oz ceramic sublimation mug, dishwasher safe.", stock: 300 },
    { name: "Gift Hamper Box Set", sku: "GFT-202", cat: gifts.id, brand: 2, hsn: "4819", gst: 18, retail: 899, wholesale: 560, distributor: 520, dealer: 540, reseller: 600, purchase: 430, moq: 5, pack: 5, packType: "SET",
      options: { Design: ["Floral", "Classic Gold", "Kids"] }, desc: "Rigid gift box set with ribbon. Sold in sets of 5.", stock: 75 },
    { name: "Diwali Diya Set (12 pcs)", sku: "DEC-301", cat: decor.id, brand: 2, hsn: "6913", gst: 12, retail: 249, wholesale: 130, distributor: 118, dealer: 124, reseller: 145, purchase: 85, moq: 24, pack: 12, packType: "PACK", flags: ["new", "best"],
      slabs: [[120, 118], [480, 105]], desc: "Hand-painted terracotta diyas, festival favourite.", stock: 960 },
    { name: "LED String Lights 10m", sku: "DEC-302", cat: decor.id, brand: 2, hsn: "9405", gst: 18, retail: 399, wholesale: 210, distributor: 190, dealer: 200, reseller: 235, purchase: 150, moq: 10, options: { Colour: ["Warm White", "Multicolour"] },
      desc: "Copper wire fairy lights, USB powered.", stock: 200 },
    { name: "A5 Spiral Notebook", sku: "STA-401", cat: stationery.id, brand: 3, hsn: "4820", gst: 12, retail: 99, wholesale: 48, distributor: 42, dealer: 45, reseller: 55, purchase: 32, moq: 50, pack: 10, packType: "PACK",
      slabs: [[200, 44], [1000, 40]], desc: "160 pages, 70 GSM ruled. Packs of 10.", stock: 2000 },
    { name: "Gel Pen Pack (Box of 20)", sku: "STA-402", cat: stationery.id, brand: 3, hsn: "9608", gst: 18, retail: 200, wholesale: 110, distributor: 98, dealer: 104, reseller: 120, purchase: 78, moq: 10, flags: ["featured"],
      desc: "Smooth 0.5 mm gel pens, blue ink, box of 20.", stock: 500 },
    { name: "Kids Backpack", sku: "STA-403", cat: stationery.id, brand: 1, hsn: "4202", gst: 18, retail: 799, wholesale: 470, distributor: 440, dealer: 455, reseller: 510, purchase: 360, moq: 6, options: { Colour: ["Blue", "Pink", "Yellow"] },
      desc: "Lightweight school bag with padded straps.", stock: 90 },
  ];

  const products: { id: string; variants: { id: string }[] }[] = [];
  for (const [i, d] of demo.entries()) {
    const optionNames = d.options ? Object.keys(d.options) : [];
    const combos: Record<string, string>[] = optionNames.reduce<Record<string, string>[]>(
      (acc, name) => acc.flatMap((c) => d.options![name].map((v) => ({ ...c, [name]: v }))), [{}]);
    const imgs = await Promise.all([0, 1].map((k) => placeholderImage(d.name.split(" ").slice(0, 2).join(" "), (i * 37 + k * 90) % 360)));
    const p = await prisma.product.create({
      data: {
        name: d.name, slug: d.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, ""), sku: d.sku, barcode: `890${String(1000000000 + i).slice(1)}`,
        description: d.desc, categoryId: d.cat, subcategoryId: d.sub, brandId: brands[d.brand].id, manufacturer: brands[d.brand].name, hsnCode: d.hsn, gstRate: d.gst,
        purchasePrice: rupees(d.purchase), retailPrice: rupees(d.retail), wholesalePrice: rupees(d.wholesale), distributorPrice: rupees(d.distributor),
        dealerPrice: rupees(d.dealer), resellerPrice: rupees(d.reseller), discountPercent: i % 4 === 0 ? 10 : 0,
        moq: d.moq, packSize: d.pack ?? 1, packType: d.packType ?? "PIECE", unitsPerCarton: d.packType === "CARTON" ? d.pack : null,
        minStockAlert: 20, weightGrams: 250 + i * 30, shippingInfo: "Dispatched in 2–4 working days",
        optionNames: optionNames.length ? optionNames : undefined,
        isFeatured: !!d.flags?.includes("featured"), isNewArrival: !!d.flags?.includes("new"), isBestseller: !!d.flags?.includes("best"),
        images: { create: imgs.map((url, k) => ({ url, sortOrder: k, alt: d.name })) },
        slabs: d.slabs ? { create: d.slabs.map(([minQty, price]) => ({ minQty, price: rupees(price) })) } : undefined,
        variants: {
          create: optionNames.length
            ? combos.map((o, k) => ({ sku: `${d.sku}-${Object.values(o).map((v) => v.replace(/\s+/g, "").slice(0, 4).toUpperCase()).join("-")}`, name: Object.values(o).join(" / "), options: o, sortOrder: k, isDefault: k === 0 }))
            : [{ sku: d.sku, name: "Default", isDefault: true }],
        },
      },
      include: { variants: true },
    });
    for (const v of p.variants) {
      await prisma.stockLevel.create({ data: { variantId: v.id, warehouseId: wh.id, onHand: d.stock } });
      await prisma.stockMovement.create({ data: { variantId: v.id, warehouseId: wh.id, type: "OPENING", qty: d.stock, onHandAfter: d.stock, reservedAfter: 0, unitCost: rupees(d.purchase), note: "Opening stock", userId: admin.id } });
    }
    products.push(p);
  }
  // A low-stock example
  const low = products[4].variants[0];
  await prisma.stockLevel.update({ where: { variantId_warehouseId: { variantId: low.id, warehouseId: wh.id } }, data: { onHand: 8 } });

  const groups = {
    gold: await prisma.customerGroup.create({ data: { name: "Gold wholesalers", description: "Top-volume wholesale buyers", priceTier: "WHOLESALE", discountPercent: 5 } }),
    north: await prisma.customerGroup.create({ data: { name: "North Bengal retailers", description: "Retail shops in North Bengal", priceTier: "WHOLESALE" } }),
  };

  const mkCustomer = async (name: string, business: string, mobile: string, type: "RETAILER" | "WHOLESALER" | "DISTRIBUTOR" | "RESELLER", tier: PriceTier, status: "APPROVED" | "PENDING", extra: Record<string, unknown> = {}) => {
    const user = await prisma.user.create({ data: { name, mobile, passwordHash: await hashPassword("Buyer@1234"), role: type === "RESELLER" ? "RESELLER" : "CUSTOMER" } });
    return prisma.customer.create({
      data: { userId: user.id, name, businessName: business, mobile, whatsapp: mobile, type, priceTier: tier, status, city: "Siliguri", state: "West Bengal", analyticsConsent: true, approvedAt: status === "APPROVED" ? new Date() : null, assignedRepId: admin.id, ...extra },
    });
  };
  const c1 = await mkCustomer("Rahul Das", "Das Garments", "9800000001", "WHOLESALER", "WHOLESALE", "APPROVED", { groupId: groups.gold.id, creditEnabled: true, creditLimit: rupees(100000) });
  const c2 = await mkCustomer("Priya Sen", "Sen Toy House", "9800000002", "RETAILER", "WHOLESALE", "APPROVED", { groupId: groups.north.id });
  await mkCustomer("Amit Roy", "Roy Distributors", "9800000003", "DISTRIBUTOR", "RETAIL", "PENDING");
  const reseller = await mkCustomer("Neha Gupta", "Neha's Online Store", "9800000004", "RESELLER", "RESELLER", "APPROVED", { resellerCode: "NEHA10", resellerMargin: 15 });
  await prisma.customerPrice.create({ data: { customerId: c1.id, productId: products[0].id, price: rupees(99) } });

  const mkCatalogue = (data: Omit<Prisma.CatalogueUncheckedCreateInput, "shareToken">, productIdx: number[], price?: Record<number, number>) =>
    prisma.catalogue.create({
      data: { ...data, shareToken: token(), products: { create: productIdx.map((i, k) => ({ productId: products[i].id, sortOrder: k, price: price?.[i] ? rupees(price[i]) : null })) } },
    });
  const now = new Date();
  await mkCatalogue({ name: "Wholesale Master Catalogue", slug: "wholesale-master", type: "GENERAL", visibility: "PUBLIC", isFeatured: true, description: "Our complete wholesale range with live slab pricing.", coverImage: await placeholderImage("Master", 220) }, products.map((_, i) => i));
  await mkCatalogue({ name: "Diwali Festival Specials", slug: "diwali-specials", type: "FESTIVAL", visibility: "PUBLIC", isFeatured: true, layout: "MAGAZINE", discountPercent: 5, validFrom: new Date(now.getTime() - 86400000), validUntil: new Date(now.getTime() + 30 * 86400000), description: "Diyas, lights and gift hampers for the festive season.", coverImage: await placeholderImage("Diwali", 30), minOrderValue: rupees(5000) }, [7, 8, 6, 5]);
  await mkCatalogue({ name: "New Arrivals – Toys", slug: "new-arrivals-toys", type: "NEW_ARRIVAL", visibility: "APPROVED_ONLY", description: "Fresh toy lines for approved buyers.", coverImage: await placeholderImage("New Toys", 280) }, [2, 3, 4]);
  await mkCatalogue({ name: "Trade Fair Preview", slug: "trade-fair-preview", type: "PRIVATE", visibility: "PASSWORD", passwordHash: await hashPassword("fair2026"), description: "Password: fair2026 (demo)", coverImage: await placeholderImage("Trade Fair", 160) }, [0, 1, 9, 10]);
  const special = await mkCatalogue({ name: "Das Garments – Special Rates", slug: "das-garments-special", type: "CUSTOMER_SPECIFIC", visibility: "SELECTED", forCustomerId: c1.id, description: "Personalised prices for Das Garments.", coverImage: await placeholderImage("Special", 340), moq: 50 }, [0, 1], { 0: 90, 1: 250 });
  await prisma.catalogueAccess.create({ data: { catalogueId: special.id, customerId: reseller.id, mode: "BLOCK" } });
  await mkCatalogue({ name: "Reseller Collection", slug: "reseller-collection", type: "B2C", visibility: "SELECTED", description: "Products approved for our resellers.", coverImage: await placeholderImage("Resellers", 100) }, [2, 5, 6, 11]).then((c) =>
    prisma.catalogueAccess.create({ data: { catalogueId: c.id, customerId: reseller.id, mode: "ALLOW" } }));

  await prisma.promotion.create({ data: { name: "Stationery week", percentOff: 8, categoryId: stationery.id, startsAt: new Date(now.getTime() - 86400000), endsAt: new Date(now.getTime() + 7 * 86400000) } });

  await prisma.setting.upsert({
    where: { key: "site.published" }, update: {},
    create: { key: "site.published", value: {
      banners: [
        { id: "b1", title: "Festive stock is here", subtitle: "Diyas, lights & hampers at wholesale rates", image: await placeholderImage("Festive", 25), link: "/c/diwali-specials", cta: "Open catalogue", active: true },
        { id: "b2", title: "Bulk T-shirts from ₹85", subtitle: "Slab pricing on 100+ pieces", image: await placeholderImage("T-Shirts", 210), link: "/product/cotton-round-neck-t-shirt", cta: "Order now", active: true },
      ],
      testimonials: [
        { name: "Rahul Das", business: "Das Garments, Siliguri", text: "Catalogue links make ordering for my shop very quick. Slab prices are clear and dispatch is on time." },
        { name: "Priya Sen", business: "Sen Toy House", text: "I order by WhatsApp directly from the catalogue. Very convenient for repeat orders." },
        { name: "Neha Gupta", business: "Online reseller", text: "Sharing catalogues with my customers is easy, and every order is tracked." },
      ],
    } },
  });
  await prisma.setting.upsert({ where: { key: "site.draft" }, update: {}, create: { key: "site.draft", value: (await prisma.setting.findUnique({ where: { key: "site.published" } }))!.value as object } });
  await prisma.setting.upsert({ where: { key: "commerce" }, update: {}, create: { key: "commerce", value: { minOrderValue: rupees(1000) } } });
  await prisma.setting.upsert({ where: { key: "business" }, update: {}, create: { key: "business", value: { upiId: "sovamart@upi", bankName: "Demo Bank", bankAccountName: "Sova Mart", bankAccountNo: "000000000000", bankIfsc: "DEMO0000001" } } });

  console.log(`✔ Demo data: ${products.length} products, 6 catalogues, 4 customers (password Buyer@1234, mobiles 9800000001–4)`);
  void c2;
}

main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
