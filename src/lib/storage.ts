import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import sharp from "sharp";
import { S3Client, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;

export class UploadError extends Error {}

function uploadDir() {
  return path.resolve(process.env.UPLOAD_DIR || "./uploads");
}
function driver() {
  return process.env.STORAGE_DRIVER === "s3" ? "s3" : "local";
}
let s3: S3Client | null = null;
function s3Client() {
  if (!s3) s3 = new S3Client({
    region: process.env.S3_REGION || "ap-south-1",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: !!process.env.S3_ENDPOINT,
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID || "", secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "" },
  });
  return s3;
}

async function put(key: string, body: Buffer, contentType: string): Promise<string> {
  if (driver() === "s3") {
    await s3Client().send(new PutObjectCommand({
      Bucket: process.env.S3_BUCKET!, Key: key, Body: body, ContentType: contentType, CacheControl: "public, max-age=31536000, immutable",
    }));
    return `${(process.env.S3_PUBLIC_URL || "").replace(/\/$/, "")}/${key}`;
  }
  const file = path.join(uploadDir(), key);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, body);
  return `/media/${key}`;
}

function newKey(ext: string) {
  const d = new Date();
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${crypto.randomBytes(12).toString("hex")}.${ext}`;
}

/**
 * Validate and store an uploaded image. The file is decoded and re-encoded with sharp, which strips
 * metadata (EXIF/GPS) and guarantees the stored file is a real image whatever its name claims.
 */
export async function saveImage(file: File, opts: { maxWidth?: number } = {}): Promise<string> {
  if (!file || file.size === 0) throw new UploadError("Empty file.");
  if (file.size > MAX_IMAGE_BYTES) throw new UploadError("Image is larger than 10 MB.");
  const input = Buffer.from(await file.arrayBuffer());
  let out: Buffer;
  try {
    out = await sharp(input, { failOn: "error" })
      .rotate()
      .resize({ width: opts.maxWidth ?? 1600, height: opts.maxWidth ?? 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new UploadError(`"${file.name}" is not a supported image (use JPG, PNG, WebP or GIF).`);
  }
  return put(newKey("webp"), out, "image/webp");
}

/** Short MP4/WebM product videos. Checked by file signature, not by name. */
export async function saveVideo(file: File): Promise<string> {
  if (file.size > MAX_VIDEO_BYTES) throw new UploadError("Video is larger than 25 MB. Use a YouTube link for longer videos.");
  const buf = Buffer.from(await file.arrayBuffer());
  const isMp4 = buf.subarray(4, 8).toString("ascii") === "ftyp";
  const isWebm = buf.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  if (!isMp4 && !isWebm) throw new UploadError("Only MP4 or WebM videos are allowed.");
  return put(newKey(isMp4 ? "mp4" : "webm"), buf, isMp4 ? "video/mp4" : "video/webm");
}

export async function deleteMedia(url: string | null | undefined) {
  if (!url) return;
  try {
    if (url.startsWith("/media/")) {
      const rel = url.slice("/media/".length);
      const file = path.resolve(uploadDir(), rel);
      if (file.startsWith(uploadDir() + path.sep)) await fs.unlink(file);
    } else if (driver() === "s3" && process.env.S3_PUBLIC_URL && url.startsWith(process.env.S3_PUBLIC_URL)) {
      const key = url.slice(process.env.S3_PUBLIC_URL.replace(/\/$/, "").length + 1);
      await s3Client().send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET!, Key: key }));
    }
  } catch { /* already gone */ }
}

/** Read a local media file (used by the /media route and PDF generation). */
export async function readLocalMedia(rel: string): Promise<Buffer | null> {
  const file = path.resolve(uploadDir(), rel);
  if (!file.startsWith(uploadDir() + path.sep)) return null;
  try { return await fs.readFile(file); } catch { return null; }
}

/** Load any stored image (local or remote) as a JPEG buffer suitable for PDFs. */
export async function imageForPdf(url: string | null | undefined, width = 600): Promise<Buffer | null> {
  if (!url) return null;
  try {
    let buf: Buffer | null = null;
    if (url.startsWith("/media/")) buf = await readLocalMedia(url.slice(7));
    else if (/^https?:\/\//.test(url)) {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (res.ok) buf = Buffer.from(await res.arrayBuffer());
    }
    if (!buf) return null;
    return await sharp(buf).resize({ width, height: width, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 78 }).toBuffer();
  } catch {
    return null;
  }
}
