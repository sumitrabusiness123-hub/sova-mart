import { readLocalMedia } from "@/lib/storage";

const TYPES: Record<string, string> = { webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", mp4: "video/mp4", webm: "video/webm" };

/** Serves locally stored uploads (STORAGE_DRIVER=local). Paths are confined to the upload directory. */
export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const parts = (await params).path;
  if (parts.some((p) => p === ".." || p.startsWith("."))) return new Response("Not found", { status: 404 });
  const rel = parts.join("/");
  const ext = rel.split(".").pop()?.toLowerCase() || "";
  if (!TYPES[ext]) return new Response("Not found", { status: 404 });
  const buf = await readLocalMedia(rel);
  if (!buf) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": TYPES[ext], "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
}
