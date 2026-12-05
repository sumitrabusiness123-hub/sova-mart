"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { CustomerStatus, CustomerType, PriceTier } from "@prisma/client";
import { prisma } from "@/lib/db";
import { can, requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { toPaise } from "@/lib/money";
import { bool, float, normalizeMobile, optStr, parseIstLocal, siteUrl, str } from "@/lib/utils";
import { hashPassword, passwordProblem } from "@/lib/password";
import { sendWhatsApp } from "@/lib/whatsapp";
import { getSetting } from "@/lib/settings";
import { customerScope } from "./scope";

const TYPES = ["RETAILER", "WHOLESALER", "DISTRIBUTOR", "DEALER", "RESELLER", "INDIVIDUAL"];
const TIERS = ["RETAIL", "WHOLESALE", "DISTRIBUTOR", "DEALER", "RESELLER"];
const go = (id: string, msg: string, kind: "ok" | "err" = "ok", tab = "") => redirect(`/admin/customers/${id}?${kind}=${encodeURIComponent(msg)}${tab ? `&tab=${tab}` : ""}`);

/** Load a customer the current staff member may act on (sales reps: only their assigned customers). */
async function scoped(perm: "customers.edit" | "customers.approve" | "customers.view", id: string) {
  const v = await requireStaff(perm);
  const c = await prisma.customer.findFirst({ where: { id, ...customerScope(v) } });
  if (!c) redirect("/admin/customers?err=Customer+not+found+or+not+assigned+to+you");
  return { v, c };
}

export async function saveCustomer(fd: FormData) {
  const v = await requireStaff("customers.edit");
  const id = optStr(fd.get("id"), 40);
  const back = id ? `/admin/customers/${id}` : "/admin/customers/new";
  const fail = (m: string) => redirect(`${back}?err=${encodeURIComponent(m)}`);
  if (id) await scoped("customers.edit", id);

  const name = str(fd.get("name"), 80);
  const mobile = normalizeMobile(fd.get("mobile"));
  if (name.length < 2) fail("Name is required.");
  if (!mobile) fail("Enter a valid 10-digit Indian mobile number.");
  const gstin = str(fd.get("gstin"), 15).toUpperCase();
  if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) fail("GSTIN format is not valid.");
  const email = str(fd.get("email"), 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("Email is not valid.");
  const clash = await prisma.customer.findFirst({ where: { mobile: mobile!, ...(id ? { id: { not: id } } : {}) } });
  if (clash) fail(`Mobile ${mobile} already belongs to ${clash.name}.`);

  const type = (TYPES.includes(str(fd.get("type"))) ? str(fd.get("type")) : "RETAILER") as CustomerType;
  const resellerCode = str(fd.get("resellerCode"), 20).toUpperCase() || null;
  if (resellerCode && !/^[A-Z0-9]{3,20}$/.test(resellerCode)) fail("Reseller code: 3–20 letters/digits.");
  if (resellerCode && (await prisma.customer.findFirst({ where: { resellerCode, ...(id ? { id: { not: id } } : {}) } }))) fail("That reseller code is taken.");

  const pricing = can(v, "pricing.edit") || can(v, "customers.approve");
  const data = {
    name, mobile: mobile!, businessName: optStr(fd.get("businessName"), 120), whatsapp: normalizeMobile(fd.get("whatsapp")) ?? mobile,
    email: email || null, type, gstin: gstin || null, city: optStr(fd.get("city"), 80), state: optStr(fd.get("state"), 80), pincode: optStr(fd.get("pincode"), 6),
    notes: optStr(fd.get("notes"), 4000),
    assignedRepId: can(v, "customers.all") ? optStr(fd.get("assignedRepId"), 40) : undefined,
    ...(pricing ? {
      priceTier: (TIERS.includes(str(fd.get("priceTier"))) ? str(fd.get("priceTier")) : "RETAIL") as PriceTier,
      groupId: optStr(fd.get("groupId"), 40),
      creditEnabled: bool(fd.get("creditEnabled")), creditLimit: toPaise(fd.get("creditLimit")) ?? 0,
      resellerCode, resellerMargin: Math.min(90, Math.max(0, float(fd.get("resellerMargin")))), restrictToCatalogues: bool(fd.get("restrictToCatalogues")),
    } : {}),
  };

  let customerId = id;
  if (id) {
    const c = await prisma.customer.update({ where: { id }, data });
    if (c.userId) await prisma.user.update({ where: { id: c.userId }, data: { name, mobile: mobile!, role: type === "RESELLER" ? "RESELLER" : "CUSTOMER" } }).catch(() => null);
  } else {
    const status = (bool(fd.get("approve")) && can(v, "customers.approve") ? "APPROVED" : "PENDING") as CustomerStatus;
    const c = await prisma.customer.create({ data: { ...data, assignedRepId: data.assignedRepId ?? v.user.id, status, approvedAt: status === "APPROVED" ? new Date() : null } });
    customerId = c.id;
  }
  // Optional login account
  const pw = str(fd.get("password"), 128);
  if (pw) {
    const problem = passwordProblem(pw);
    if (problem) go(customerId!, `Customer saved, but the password was not set: ${problem}`, "err");
    const c = await prisma.customer.findUniqueOrThrow({ where: { id: customerId! } });
    const role = type === "RESELLER" ? "RESELLER" : "CUSTOMER";
    if (c.userId) await prisma.user.update({ where: { id: c.userId }, data: { passwordHash: await hashPassword(pw) } });
    else {
      const taken = await prisma.user.findUnique({ where: { mobile: mobile! } });
      if (taken) go(customerId!, "Customer saved, but a login with this mobile already exists.", "err");
      const u = await prisma.user.create({ data: { name, mobile: mobile!, passwordHash: await hashPassword(pw), role } });
      await prisma.customer.update({ where: { id: c.id }, data: { userId: u.id } });
    }
    await prisma.session.deleteMany({ where: { user: { customer: { id: c.id } } } });
  }
  await audit(v.user.id, id ? "customer.update" : "customer.create", "Customer", customerId, { name, mobile, passwordChanged: !!pw });
  revalidatePath("/admin/customers");
  go(customerId!, id ? "Customer saved." : "Customer created.");
}

export async function setCustomerStatus(fd: FormData) {
  const { v, c } = await scoped("customers.approve", str(fd.get("id"), 40));
  const status = str(fd.get("status")) as CustomerStatus;
  if (!["APPROVED", "REJECTED", "SUSPENDED", "PENDING"].includes(status)) go(c.id, "Unknown status.", "err");
  const tier = str(fd.get("priceTier"));
  await prisma.customer.update({
    where: { id: c.id },
    data: { status, approvedAt: status === "APPROVED" ? c.approvedAt ?? new Date() : c.approvedAt, ...(TIERS.includes(tier) ? { priceTier: tier as PriceTier } : {}) },
  });
  if (status === "SUSPENDED" && c.userId) await prisma.session.deleteMany({ where: { userId: c.userId } });
  await audit(v.user.id, `customer.${status.toLowerCase()}`, "Customer", c.id, { from: c.status, tier });
  revalidatePath("/admin", "layout");
  if (bool(fd.get("notify")) && status === "APPROVED") {
    const b = await getSetting("business");
    const r = await sendWhatsApp(c.whatsapp || c.mobile, `Hello ${c.name}, your ${b.name} wholesale account is approved. Log in to see your prices and order: ${siteUrl("/login")}`);
    if (!r.sent) redirect(r.link);
  }
  go(c.id, `Customer ${status.toLowerCase()}.`);
}

export async function bulkApprove(fd: FormData) {
  const v = await requireStaff("customers.approve");
  const ids = fd.getAll("ids").map(String);
  const status = str(fd.get("bulk")) as CustomerStatus;
  if (!ids.length || !["APPROVED", "REJECTED", "SUSPENDED"].includes(status)) redirect("/admin/customers?err=Select+customers+and+an+action");
  const r = await prisma.customer.updateMany({ where: { id: { in: ids }, ...customerScope(v) }, data: { status, ...(status === "APPROVED" ? { approvedAt: new Date() } : {}) } });
  if (status === "SUSPENDED") await prisma.session.deleteMany({ where: { user: { customer: { id: { in: ids } } } } });
  await audit(v.user.id, `customer.bulk_${status.toLowerCase()}`, "Customer", null, { ids });
  revalidatePath("/admin", "layout");
  redirect(`/admin/customers?ok=${r.count}+customer(s)+updated`);
}

export async function addFollowUp(fd: FormData) {
  const { v, c } = await scoped("customers.view", str(fd.get("id"), 40));
  const note = str(fd.get("note"), 1000);
  const due = parseIstLocal(fd.get("dueAt"));
  if (!note || !due) go(c.id, "Follow-up needs a note and a date.", "err", "followups");
  await prisma.followUp.create({ data: { customerId: c.id, note, dueAt: due!, assignedToId: optStr(fd.get("assignedToId"), 40) ?? v.user.id } });
  await audit(v.user.id, "followup.create", "Customer", c.id);
  go(c.id, "Follow-up scheduled.", "ok", "followups");
}

export async function completeFollowUp(fd: FormData) {
  const v = await requireStaff("customers.view");
  const f = await prisma.followUp.findUniqueOrThrow({ where: { id: str(fd.get("followUpId"), 40) } });
  await scoped("customers.view", f.customerId);
  await prisma.followUp.update({ where: { id: f.id }, data: { status: f.status === "DONE" ? "OPEN" : "DONE", doneAt: f.status === "DONE" ? null : new Date() } });
  await audit(v.user.id, "followup.toggle", "FollowUp", f.id);
  const ret = str(fd.get("return"), 200);
  if (ret.startsWith("/admin/")) redirect(ret);
  go(f.customerId, "Follow-up updated.", "ok", "followups");
}

export async function saveCustomerPrice(fd: FormData) {
  const v = await requireStaff("pricing.edit");
  const { c } = await scoped("customers.view", str(fd.get("id"), 40));
  const sku = str(fd.get("sku"), 60).toUpperCase();
  const product = await prisma.product.findFirst({ where: { OR: [{ sku }, { variants: { some: { sku } } }] } });
  if (!product) go(c.id, `No product with SKU ${sku}.`, "err", "pricing");
  const price = toPaise(fd.get("price"));
  if (!price || price <= 0) go(c.id, "Enter a valid price.", "err", "pricing");
  await prisma.customerPrice.upsert({ where: { customerId_productId: { customerId: c.id, productId: product!.id } }, create: { customerId: c.id, productId: product!.id, price: price! }, update: { price: price! } });
  await audit(v.user.id, "pricing.customer_price", "Customer", c.id, { productId: product!.id, price });
  go(c.id, `Special price set for ${product!.name}.`, "ok", "pricing");
}

export async function removeCustomerPrice(fd: FormData) {
  const v = await requireStaff("pricing.edit");
  const id = str(fd.get("id"), 40);
  await prisma.customerPrice.deleteMany({ where: { customerId: id, productId: str(fd.get("productId"), 40) } });
  await audit(v.user.id, "pricing.customer_price_remove", "Customer", id);
  go(id, "Special price removed.", "ok", "pricing");
}

export async function deleteCustomer(fd: FormData) {
  const v = await requireStaff("customers.approve");
  const { c } = await scoped("customers.edit", str(fd.get("id"), 40));
  const orders = await prisma.order.count({ where: { customerId: c.id } });
  if (orders) go(c.id, "This customer has orders, so it can’t be deleted. Suspend the account instead.", "err");
  await prisma.customer.delete({ where: { id: c.id } });
  if (c.userId) await prisma.user.delete({ where: { id: c.userId } }).catch(() => null);
  await audit(v.user.id, "customer.delete", "Customer", c.id, { name: c.name, mobile: c.mobile });
  redirect(`/admin/customers?ok=${encodeURIComponent(`Deleted ${c.name}.`)}`);
}
