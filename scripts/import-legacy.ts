/**
 * Import categories and shop contact details from the previous PHP site (legacy/data/*.json).
 * Safe to run more than once: categories are upserted by slug, and placeholder values such as
 * "[Email address]" are skipped. Usage: npm run legacy:import [path/to/data.json]
 */
import "dotenv/config";
import { readFileSync, existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_-]+/g, "-").slice(0, 80);
const real = (v: unknown) => (typeof v === "string" && v.trim() && !/\[[^\]]+\]/.test(v) ? v.trim() : "");

async function main() {
  const files = [process.argv[2], "legacy/data/site.json", "legacy/data/defaults.json"].filter((f): f is string => !!f && existsSync(f));
  if (!files.length) throw new Error("No legacy data file found.");
  const data = JSON.parse(readFileSync(files[0], "utf8")) as { shop?: Record<string, string>; categories?: { name: string; desc?: string }[] };
  console.log(`Reading ${files[0]}`);

  let n = 0;
  for (const [i, c] of (data.categories ?? []).entries()) {
    if (!real(c.name)) continue;
    await prisma.category.upsert({ where: { slug: slugify(c.name) }, update: {}, create: { name: c.name.trim(), slug: slugify(c.name), description: real(c.desc) || null, sortOrder: i } });
    n++;
  }
  console.log(`Categories imported/kept: ${n}`);

  if (data.shop) {
    const row = await prisma.setting.findUnique({ where: { key: "business" } });
    const cur = (row?.value ?? {}) as Record<string, string>;
    const next = { ...cur } as Record<string, string>;
    for (const [from, to] of [["address", "address"], ["phone", "phone"], ["whatsapp", "whatsapp"], ["email", "email"], ["hours", "hours"]] as const) {
      const v = real(data.shop[from]);
      if (v && !cur[to]) next[to] = v;
    }
    await prisma.setting.upsert({ where: { key: "business" }, create: { key: "business", value: next }, update: { value: next } });
    console.log("Business contact details merged (existing values kept).");
  }
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
