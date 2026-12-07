import type { MetadataRoute } from "next";
import { getSetting } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const [b, d] = await Promise.all([getSetting("business"), getSetting("site.published")]);
  return {
    name: b.name, short_name: b.name, description: b.tagline, start_url: "/", display: "standalone",
    background_color: d.theme.background, theme_color: d.theme.primary,
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
