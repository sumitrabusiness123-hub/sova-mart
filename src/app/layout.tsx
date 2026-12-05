import type { Metadata, Viewport } from "next";
import "./globals.css";
import { getSetting } from "@/lib/settings";
import { getDesign, themeStyle, fontHref } from "@/lib/design";
import { siteUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [seo, business] = await Promise.all([getSetting("seo"), getSetting("business")]);
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: seo.title, template: `%s | ${business.name}` },
    description: seo.description,
    keywords: seo.keywords,
    applicationName: business.name,
    manifest: "/manifest.webmanifest",
    icons: { icon: "/icon.svg", apple: "/icon.svg" },
    openGraph: { type: "website", siteName: business.name, title: seo.title, description: seo.description, images: seo.ogImage ? [seo.ogImage] : undefined, locale: "en_IN" },
    twitter: { card: "summary_large_image" },
    verification: seo.googleVerification ? { google: seo.googleVerification } : undefined,
    alternates: { canonical: "/" },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const { design } = await getDesign();
  return { themeColor: design.theme.primary, width: "device-width", initialScale: 1 };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { design } = await getDesign();
  const font = fontHref(design);
  return (
    <html lang="en-IN">
      <head>
        <style dangerouslySetInnerHTML={{ __html: themeStyle(design) }} />
        {font && <link rel="stylesheet" href={font} />}
      </head>
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
