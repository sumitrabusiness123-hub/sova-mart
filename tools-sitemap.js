// Regenerates sitemap.xml from the product catalog. Run: node tools-sitemap.js
const fs = require("fs");
global.window = {};
eval(fs.readFileSync(__dirname + "/assets/js/products.js", "utf8"));
const base = "https://www.sovamart.in/";
const today = new Date().toISOString().slice(0, 10);
const urls = [
  ["", "1.0", "daily"], ["shop.html", "0.9", "daily"],
  ...window.CATEGORIES.map((c) => [`shop.html?cat=${c.id}`, "0.8", "weekly"]),
  ...window.PRODUCTS.map((p) => [`product.html?id=${p.id}`, "0.7", "weekly"]),
  ["about.html", "0.5", "monthly"], ["contact.html", "0.5", "monthly"], ["policies.html", "0.3", "yearly"]
];
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([u, pr, cf]) => `  <url><loc>${base}${u.replace(/&/g, "&amp;")}</loc><lastmod>${today}</lastmod><changefreq>${cf}</changefreq><priority>${pr}</priority></url>`).join("\n")}
</urlset>
`;
fs.writeFileSync(__dirname + "/sitemap.xml", xml);
console.log(`sitemap.xml: ${urls.length} URLs`);
