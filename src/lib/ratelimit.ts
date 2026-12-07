import "server-only";
import { prisma } from "./db";

/**
 * Fixed-window rate limiter backed by the database, so it works across multiple app instances.
 * Returns true when the request is allowed.
 */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<boolean> {
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowSec * 1000);
  try {
    const row = await prisma.rateLimit.findUnique({ where: { key } });
    if (!row || row.resetAt < now) {
      if (Math.random() < 0.01) void cleanupRateLimits().catch(() => {}); // occasional sweep of expired windows
      await prisma.rateLimit.upsert({ where: { key }, create: { key, count: 1, resetAt }, update: { count: 1, resetAt } });
      return true;
    }
    if (row.count >= limit) return false;
    await prisma.rateLimit.update({ where: { key }, data: { count: { increment: 1 } } });
    return true;
  } catch {
    return true; // fail open rather than lock everyone out if the table is unavailable
  }
}

export async function cleanupRateLimits() {
  await prisma.rateLimit.deleteMany({ where: { resetAt: { lt: new Date() } } });
}
