import "server-only";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { ZodError, type ZodType } from "zod";
import { clientIp } from "./auth";
import { rateLimit } from "./ratelimit";
import { logError } from "./audit";

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: string[]) { super(message); }
}

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function body<T>(req: Request, schema: ZodType<T>, maxBytes = 200_000): Promise<T> {
  const text = await req.text();
  if (text.length > maxBytes) throw new ApiError(413, "Request too large.");
  let raw: unknown;
  try { raw = text ? JSON.parse(text) : {}; } catch { throw new ApiError(400, "Invalid JSON."); }
  return schema.parse(raw);
}

export async function limit(name: string, max: number, windowSec: number) {
  const ip = clientIp(await headers());
  if (!(await rateLimit(`${name}:${ip}`, max, windowSec))) throw new ApiError(429, "Too many requests. Please slow down.");
  return ip;
}

/** Wrap a route handler with consistent error responses and error logging. */
export function handler<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof ApiError) return json({ error: e.message, details: e.details }, e.status);
      if (e instanceof ZodError) return json({ error: "Please check the highlighted fields.", details: e.issues.map((i) => `${i.path.join(".") || "field"}: ${i.message}`) }, 422);
      if (e && typeof e === "object" && "digest" in e) throw e; // Next.js redirect/notFound
      await logError(e, { route: "api" });
      return json({ error: "Something went wrong. Please try again." }, 500);
    }
  };
}
