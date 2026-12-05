"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireCustomer } from "@/lib/auth";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/password";
import { normalizeMobile, optStr, str } from "@/lib/utils";

export async function updateProfile(fd: FormData) {
  const { customer, user } = await requireCustomer();
  const name = str(fd.get("name"), 80);
  if (name.length < 2) redirect("/account/profile?err=Name+is+required");
  const gstin = optStr(fd.get("gstin"), 15)?.toUpperCase() ?? null;
  if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) redirect("/account/profile?err=GSTIN+format+is+not+valid");
  await prisma.customer.update({
    where: { id: customer.id },
    data: {
      name, businessName: optStr(fd.get("businessName"), 120), whatsapp: normalizeMobile(fd.get("whatsapp")) ?? customer.mobile,
      email: optStr(fd.get("email"), 120), gstin, city: optStr(fd.get("city"), 80), state: optStr(fd.get("state"), 80),
      pincode: optStr(fd.get("pincode"), 6), analyticsConsent: fd.get("consent") === "on",
    },
  });
  await prisma.user.update({ where: { id: user.id }, data: { name } });
  revalidatePath("/account");
  redirect("/account/profile?ok=Profile+saved");
}

export async function changePassword(fd: FormData) {
  const { user } = await requireCustomer();
  const next = str(fd.get("password"), 128);
  if (!(await verifyPassword(str(fd.get("current"), 128), user.passwordHash))) redirect("/account/profile?err=Current+password+is+wrong");
  const problem = passwordProblem(next);
  if (problem) redirect("/account/profile?err=" + encodeURIComponent(problem));
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next) } });
  redirect("/account/profile?ok=Password+changed");
}

export async function deleteMyData() {
  // Privacy control: removes tracked browsing activity for this customer
  const { customer } = await requireCustomer();
  await prisma.activityEvent.deleteMany({ where: { customerId: customer.id } });
  await prisma.customer.update({ where: { id: customer.id }, data: { analyticsConsent: false } });
  redirect("/account/profile?ok=Your+activity+history+was+deleted");
}

export async function saveAddress(fd: FormData) {
  const { customer } = await requireCustomer();
  const id = str(fd.get("id"), 40);
  const data = {
    label: str(fd.get("label"), 40) || "Shop", name: str(fd.get("name"), 80), phone: normalizeMobile(fd.get("phone")) ?? customer.mobile,
    line1: str(fd.get("line1"), 200), line2: optStr(fd.get("line2"), 200), city: str(fd.get("city"), 80), state: str(fd.get("state"), 80), pincode: str(fd.get("pincode"), 6),
  };
  if (!data.line1 || !data.city || !data.state || !/^\d{6}$/.test(data.pincode)) redirect("/account/addresses?err=Please+fill+address,+city,+state+and+a+6-digit+PIN");
  if (id) await prisma.address.updateMany({ where: { id, customerId: customer.id }, data });
  else await prisma.address.create({ data: { ...data, customerId: customer.id, isDefault: (await prisma.address.count({ where: { customerId: customer.id } })) === 0 } });
  revalidatePath("/account/addresses");
  redirect("/account/addresses?ok=Address+saved");
}

export async function deleteAddress(fd: FormData) {
  const { customer } = await requireCustomer();
  await prisma.address.deleteMany({ where: { id: str(fd.get("id"), 40), customerId: customer.id } });
  revalidatePath("/account/addresses");
}

export async function setDefaultAddress(fd: FormData) {
  const { customer } = await requireCustomer();
  const id = str(fd.get("id"), 40);
  await prisma.$transaction([
    prisma.address.updateMany({ where: { customerId: customer.id }, data: { isDefault: false } }),
    prisma.address.updateMany({ where: { id, customerId: customer.id }, data: { isDefault: true } }),
  ]);
  revalidatePath("/account/addresses");
}

export async function respondToQuote(fd: FormData) {
  const { customer } = await requireCustomer();
  const id = str(fd.get("id"), 40);
  const accept = fd.get("do") === "accept";
  const q = await prisma.order.findFirst({ where: { id, customerId: customer.id, kind: "QUOTATION", quoteStatus: "SENT" } });
  if (!q) redirect("/account/orders");
  await prisma.order.update({ where: { id }, data: { quoteStatus: accept ? "ACCEPTED" : "REJECTED" } });
  await prisma.orderStatusLog.create({ data: { orderId: id, status: accept ? "QUOTE_ACCEPTED" : "QUOTE_REJECTED", note: "By customer" } });
  redirect(`/order/${q.number}`);
}
