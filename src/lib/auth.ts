import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Role, Customer, User } from "@prisma/client";
import { prisma } from "./db";
import { randomToken, sha256 } from "./utils";
import { DEFAULT_ROLE_PERMISSIONS, isStaff, type Permission } from "./rbac";

export const SESSION_COOKIE = "sm_session";
const STAFF_TTL_H = 12;
const CUSTOMER_TTL_H = 24 * 30;

export type Viewer = {
  user: User | null;
  customer: Customer | null;
  isStaff: boolean;
  permissions: Set<Permission>;
};

export async function createSession(user: Pick<User, "id" | "role">) {
  const token = randomToken(32);
  const h = await headers();
  const ttlH = isStaff(user.role) ? STAFF_TTL_H : CUSTOMER_TTL_H;
  const expiresAt = new Date(Date.now() + ttlH * 3600_000);
  await prisma.session.create({
    data: {
      id: sha256(token), userId: user.id, expiresAt,
      ip: clientIp(h), userAgent: (h.get("user-agent") || "").slice(0, 250),
    },
  });
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await prisma.session.deleteMany({ where: { id: sha256(token) } });
  jar.delete(SESSION_COOKIE);
}

export function clientIp(h: Headers): string {
  return (h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "unknown").trim();
}

export async function permissionsFor(role: Role): Promise<Set<Permission>> {
  const rows = await prisma.rolePermission.findMany({ where: { role } });
  if (rows.length === 0) return new Set(DEFAULT_ROLE_PERMISSIONS[role]);
  return new Set(rows.map((r) => r.permission as Permission));
}

/** The person making this request (cached per request). */
export const getViewer = cache(async (): Promise<Viewer> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const empty: Viewer = { user: null, customer: null, isStaff: false, permissions: new Set() };
  if (!token) return empty;
  const session = await prisma.session.findUnique({
    where: { id: sha256(token) },
    include: { user: { include: { customer: true } } },
  });
  if (!session || session.expiresAt < new Date() || !session.user.isActive) return empty;
  const { customer, ...user } = session.user;
  const staff = isStaff(user.role);
  return {
    user: user as User,
    customer: customer ?? null,
    isStaff: staff,
    permissions: staff ? await permissionsFor(user.role) : new Set(),
  };
});

export function can(v: Viewer, p: Permission): boolean {
  return v.isStaff && (v.user?.role === "SUPER_ADMIN" || v.permissions.has(p));
}

/** Use at the top of every admin page and server action. */
export async function requireStaff(permission?: Permission): Promise<Viewer & { user: User }> {
  const v = await getViewer();
  if (!v.user || !v.isStaff) redirect("/admin/login");
  if (permission && !can(v, permission)) redirect("/admin?denied=" + encodeURIComponent(permission));
  return v as Viewer & { user: User };
}

export async function requireCustomer(next = "/account"): Promise<Viewer & { user: User; customer: Customer }> {
  const v = await getViewer();
  if (!v.user || !v.customer) redirect("/login?next=" + encodeURIComponent(next));
  return v as Viewer & { user: User; customer: Customer };
}

/** Customers whose account is approved get B2B pricing; everyone else is treated as a retail guest. */
export function isApproved(v: Viewer): boolean {
  return !!v.customer && v.customer.status === "APPROVED";
}
