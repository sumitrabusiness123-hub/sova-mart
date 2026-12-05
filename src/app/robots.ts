import type { MetadataRoute } from "next";
import { getSetting } from "@/lib/settings";
import { siteUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const seo = await getSetting("seo");
  const extra = seo.robotsDisallow.split(/\r?\n/).map((s) => s.trim()).filter((s) => s.startsWith("/"));
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/account", "/api", "/cart", "/checkout", "/order", ...extra] }],
    sitemap: siteUrl("/sitemap.xml"),
    host: siteUrl(),
  };
}
