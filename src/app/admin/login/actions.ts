"use server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { clientIp, createSession, destroySession } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { rateLimit } from "@/lib/ratelimit";
import { isStaff } from "@/lib/rbac";
import { audit } from "@/lib/audit";

export async function staffLogin(fd: FormData) {
  const email = String(fd.get("email") || "").toLowerCase().trim().slice(0, 120);
  const password = String(fd.get("password") || "").slice(0, 128);
  const ip = clientIp(await headers());
  if (!(await rateLimit(`staff-login:${ip}`, 20, 900)) || !(await rateLimit(`staff-login:${email}`, 8, 900)))
    redirect("/admin/login?err=" + encodeURIComponent("Too many attempts. Try again in 15 minutes."));
  const user = await prisma.user.findUnique({ where: { email } });
  const ok = !!user && user.isActive && isStaff(user.role) && (await verifyPassword(password, user.passwordHash));
  if (!ok) {
    await audit(user?.id, "auth.staff_login_failed", "User", user?.id, { email });
    redirect("/admin/login?err=" + encodeURIComponent("Email or password is incorrect."));
  }
  await createSession(user!);
  await audit(user!.id, "auth.staff_login", "User", user!.id);
  redirect("/admin");
}

export async function staffLogout() {
  await destroySession();
  redirect("/admin/login");
}
