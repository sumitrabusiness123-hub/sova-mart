import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { getViewer, can } from "./auth";
import { getSetting, type SiteDesign } from "./settings";

/** Published design for visitors; the draft when a staff member has preview mode on. */
export const getDesign = cache(async (): Promise<{ design: SiteDesign; preview: boolean }> => {
  const jar = await cookies();
  if (jar.get("sm_preview")?.value === "1") {
    const v = await getViewer();
    if (can(v, "design.edit")) return { design: await getSetting("site.draft"), preview: true };
  }
  return { design: await getSetting("site.published"), preview: false };
});

export function themeStyle(d: SiteDesign): string {
  const font = d.theme.font && d.theme.font !== "System" ? `"${d.theme.font}", ` : "";
  const safe = (c: string, def: string) => (/^#[0-9a-fA-F]{3,8}$/.test(c) ? c : def);
  return `:root{--brand:${safe(d.theme.primary, "#2b3a67")};--accent:${safe(d.theme.accent, "#ff7a59")};--bg:${safe(d.theme.background, "#fffdf8")};--radius:${Math.max(0, Math.min(32, Number(d.theme.radius) || 14))}px;--font:${font}system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}`;
}

export function fontHref(d: SiteDesign): string | null {
  if (!d.theme.font || d.theme.font === "System") return null;
  return `https://fonts.googleapis.com/css2?family=${encodeURIComponent(d.theme.font)}:wght@400;500;600;700;800&display=swap`;
}
