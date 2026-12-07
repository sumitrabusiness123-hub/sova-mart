"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { bool, int, optStr, slugify, str } from "@/lib/utils";
import { saveImage, UploadError } from "@/lib/storage";

const back = (msg: string, kind: "ok" | "err" = "ok") => redirect(`/admin/categories?${kind}=${encodeURIComponent(msg)}`);

async function image(fd: FormData, key: string) {
  const f = fd.get(key);
  if (!(f instanceof File) || f.size === 0) return undefined;
  try { return await saveImage(f, { maxWidth: 1200 }); } catch (e) { back(e instanceof UploadError ? e.message : "Upload failed", "err"); }
}

export async function saveCategory(fd: FormData) {
  const v = await requireStaff("categories.edit");
  const id = optStr(fd.get("id"), 40);
  const name = str(fd.get("name"), 100);
  if (name.length < 2) back("Category name is required.", "err");
  const slug = slugify(str(fd.get("slug"), 100) || name);
  if (await prisma.category.findFirst({ where: { slug, ...(id ? { id: { not: id } } : {}) } })) back(`The slug "${slug}" is already used.`, "err");
  const parentId = optStr(fd.get("parentId"), 40);
  if (id && parentId === id) back("A category cannot be its own parent.", "err");
  const img = await image(fd, "imageFile");
  const data = {
    name, slug, parentId, description: optStr(fd.get("description"), 1000), sortOrder: int(fd.get("sortOrder")),
    isActive: bool(fd.get("isActive")), seoTitle: optStr(fd.get("seoTitle"), 120), seoDescription: optStr(fd.get("seoDescription"), 300),
    ...(img ? { image: img } : {}), ...(bool(fd.get("removeImage")) ? { image: null } : {}),
  };
  const c = id ? await prisma.category.update({ where: { id }, data }) : await prisma.category.create({ data });
  await audit(v.user.id, id ? "category.update" : "category.create", "Category", c.id, { name });
  revalidatePath("/", "layout");
  back(`Saved "${name}".`);
}

export async function deleteCategory(fd: FormData) {
  const v = await requireStaff("categories.edit");
  const id = str(fd.get("id"), 40);
  const c = await prisma.category.findUniqueOrThrow({ where: { id }, include: { _count: { select: { products: true, subProducts: true, children: true } } } });
  if (c._count.products + c._count.subProducts > 0) back(`"${c.name}" still has products. Move them to another category first.`, "err");
  await prisma.category.updateMany({ where: { parentId: id }, data: { parentId: c.parentId } });
  await prisma.category.delete({ where: { id } });
  await audit(v.user.id, "category.delete", "Category", id, { name: c.name });
  revalidatePath("/", "layout");
  back(`Deleted "${c.name}".`);
}

export async function saveBrand(fd: FormData) {
  const v = await requireStaff("categories.edit");
  const id = optStr(fd.get("id"), 40);
  const name = str(fd.get("name"), 100);
  if (name.length < 1) back("Brand name is required.", "err");
  const slug = slugify(name);
  if (await prisma.brand.findFirst({ where: { OR: [{ slug }, { name }], ...(id ? { id: { not: id } } : {}) } })) back(`Brand "${name}" already exists.`, "err");
  const logo = await image(fd, "logoFile");
  const data = { name, slug, isFeatured: bool(fd.get("isFeatured")), ...(logo ? { logo } : {}) };
  const b = id ? await prisma.brand.update({ where: { id }, data }) : await prisma.brand.create({ data });
  await audit(v.user.id, id ? "brand.update" : "brand.create", "Brand", b.id, { name });
  revalidatePath("/", "layout");
  back(`Saved brand "${name}".`);
}

export async function deleteBrand(fd: FormData) {
  const v = await requireStaff("categories.edit");
  const id = str(fd.get("id"), 40);
  const b = await prisma.brand.delete({ where: { id } }); // products keep working; brandId is set null by the relation
  await audit(v.user.id, "brand.delete", "Brand", id, { name: b.name });
  back(`Deleted brand "${b.name}".`);
}
