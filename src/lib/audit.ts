import "server-only";
import { headers } from "next/headers";
import { prisma } from "./db";
import { clientIp } from "./auth";

/** Record who changed what. Never throws (auditing must not break the action). */
export async function audit(userId: string | null | undefined, action: string, entity: string, entityId?: string | null, details?: Record<string, unknown>) {
  try {
    let ip: string | null = null;
    try { ip = clientIp(await headers()); } catch { /* outside a request */ }
    await prisma.auditLog.create({ data: { userId: userId ?? null, action, entity, entityId: entityId ?? null, details: (details ?? undefined) as object | undefined, ip } });
  } catch (e) {
    console.error("[audit] failed", e);
  }
}

export async function logError(err: unknown, context?: Record<string, unknown>) {
  const e = err instanceof Error ? err : new Error(String(err));
  console.error("[error]", e.message, context ?? "", e.stack);
  try {
    await prisma.errorLog.create({ data: { message: e.message.slice(0, 1000), stack: e.stack?.slice(0, 4000), context: (context ?? undefined) as object | undefined } });
  } catch { /* database unavailable */ }
}
