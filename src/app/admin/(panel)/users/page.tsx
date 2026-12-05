import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Role } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { bool, fmtDate, normalizeMobile, optStr, str } from "@/lib/utils";
import { hashPassword, passwordProblem } from "@/lib/password";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, ROLE_LABEL, STAFF_ROLES, type Permission } from "@/lib/rbac";
import { Check, Field, Flash, PageHead, Pill, Section } from "@/components/admin-ui";

const back = (m: string, kind: "ok" | "err" = "ok", extra = "") => redirect(`/admin/users?${extra}${kind}=${encodeURIComponent(m)}`);

async function saveUser(fd: FormData) {
  "use server";
  const v = await requireStaff("users.manage");
  const id = optStr(fd.get("id"), 40);
  const extra = id ? `edit=${id}&` : "new=1&";
  const name = str(fd.get("name"), 80);
  const email = str(fd.get("email"), 120).toLowerCase();
  const mobile = str(fd.get("mobile"), 20) ? normalizeMobile(fd.get("mobile")) : null;
  const role = str(fd.get("role")) as Role;
  if (!name) back("Name is required.", "err", extra);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) back("A valid email is required for staff login.", "err", extra);
  if (str(fd.get("mobile"), 20) && !mobile) back("Mobile number is not valid.", "err", extra);
  if (!STAFF_ROLES.includes(role)) back("Choose a staff role.", "err", extra);
  if (role === "SUPER_ADMIN" && v.user.role !== "SUPER_ADMIN") back("Only a Super Admin can create Super Admins.", "err", extra);
  if (await prisma.user.findFirst({ where: { OR: [{ email }, ...(mobile ? [{ mobile }] : [])], ...(id ? { id: { not: id } } : {}) } })) back("Email or mobile already belongs to another account.", "err", extra);
  const existing = id ? await prisma.user.findUnique({ where: { id } }) : null;
  if (existing && !STAFF_ROLES.includes(existing.role)) back("Customer accounts are managed under Customers.", "err");
  const isActive = bool(fd.get("isActive"));
  if (existing?.id === v.user.id && (!isActive || role !== existing.role)) back("You can’t deactivate yourself or change your own role.", "err", extra);
  if (existing?.role === "SUPER_ADMIN" && (role !== "SUPER_ADMIN" || !isActive) && (await prisma.user.count({ where: { role: "SUPER_ADMIN", isActive: true } })) <= 1) back("At least one active Super Admin must remain.", "err", extra);
  const pw = str(fd.get("password"), 128);
  if (!id && !pw) back("Set an initial password.", "err", extra);
  if (pw) { const p = passwordProblem(pw); if (p) back(p, "err", extra); }
  const data = { name, email, mobile, role, isActive, ...(pw ? { passwordHash: await hashPassword(pw) } : {}) };
  const u = id ? await prisma.user.update({ where: { id }, data }) : await prisma.user.create({ data: { ...data, passwordHash: data.passwordHash! } });
  if (pw || !isActive || (existing && existing.role !== role)) await prisma.session.deleteMany({ where: { userId: u.id } });
  await audit(v.user.id, id ? "user.update" : "user.create", "User", u.id, { email, role, isActive, passwordChanged: !!pw });
  back(`Saved ${name}.`, "ok", `edit=${u.id}&`);
}

async function savePermissions(fd: FormData) {
  "use server";
  const v = await requireStaff("users.manage");
  const roles = STAFF_ROLES.filter((r) => r !== "SUPER_ADMIN");
  const perms = Object.keys(PERMISSIONS) as Permission[];
  await prisma.$transaction(async (tx) => {
    for (const role of roles) {
      await tx.rolePermission.deleteMany({ where: { role } });
      const granted = perms.filter((p) => fd.get(`${role}:${p}`) === "on");
      // "__configured__" marks the role as customised, so an empty selection really means "no permissions"
      await tx.rolePermission.createMany({ data: ["__configured__", ...granted].map((permission) => ({ role, permission })) });
    }
  });
  await audit(v.user.id, "roles.update", "RolePermission", null);
  revalidatePath("/admin", "layout");
  back("Role permissions saved. They apply on each user’s next request.", "ok", "tab=roles&");
}

async function resetPermissions() {
  "use server";
  const v = await requireStaff("users.manage");
  await prisma.rolePermission.deleteMany({});
  await audit(v.user.id, "roles.reset", "RolePermission", null);
  back("Permissions reset to defaults.", "ok", "tab=roles&");
}

export default async function Page({ searchParams }: { searchParams: Promise<{ edit?: string; new?: string; tab?: string; ok?: string; err?: string }> }) {
  const v = await requireStaff("users.manage");
  const sp = await searchParams;
  const [users, overrides] = await Promise.all([
    prisma.user.findMany({ where: { role: { in: STAFF_ROLES } }, orderBy: [{ isActive: "desc" }, { name: "asc" }], include: { _count: { select: { assignedCustomers: true } } } }),
    prisma.rolePermission.findMany(),
  ]);
  const u = users.find((x) => x.id === sp.edit);
  const roleHas = (role: Role, p: Permission) => {
    const o = overrides.filter((r) => r.role === role);
    return o.length ? o.some((r) => r.permission === p) : DEFAULT_ROLE_PERMISSIONS[role].includes(p);
  };
  const tab = sp.tab === "roles" ? "roles" : "users";

  return (
    <div>
      <PageHead title="Users & roles" sub="Staff accounts and what each role can do. Customers and resellers are managed under Customers." actions={<Link href="/admin/users?new=1" className="btn-primary btn-sm">+ New staff user</Link>} />
      <Flash sp={sp} />
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {[["users", "Staff"], ["roles", "Role permissions"]].map(([k, l]) => <Link key={k} href={`/admin/users?tab=${k}`} className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab === k ? "border-brand text-brand" : "border-transparent text-slate-500"}`}>{l}</Link>)}
      </div>
      {tab === "users" ? (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="card overflow-x-auto lg:col-span-2">
            <table className="tbl">
              <thead><tr><th>Name</th><th>Role</th><th className="text-right">Customers</th><th>Last login</th><th>Status</th></tr></thead>
              <tbody>
                {users.map((x) => (
                  <tr key={x.id}>
                    <td><Link className="font-semibold hover:text-brand" href={`/admin/users?edit=${x.id}`}>{x.name}</Link>{x.id === v.user!.id && <span className="ml-1 text-xs text-slate-500">(you)</span>}<span className="block text-xs text-slate-500">{x.email}{x.mobile ? ` · ${x.mobile}` : ""}</span></td>
                    <td>{ROLE_LABEL[x.role]}</td><td className="text-right">{x._count.assignedCustomers}</td>
                    <td className="text-xs">{x.lastLoginAt ? fmtDate(x.lastLoginAt, true) : "never"}</td>
                    <td><Pill value={x.isActive ? "ACTIVE" : "SUSPENDED"} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(u || sp.new) && (
            <Section title={u ? `Edit ${u.name}` : "New staff user"}>
              <form action={saveUser} className="space-y-3" key={u?.id ?? "new"}>
                {u && <input type="hidden" name="id" value={u.id} />}
                <Field name="name" label="Name" required defaultValue={u?.name} />
                <Field name="email" label="Email (login)" type="email" required defaultValue={u?.email} />
                <Field name="mobile" label="Mobile" defaultValue={u?.mobile} />
                <div><label className="label" htmlFor="rl">Role</label><select id="rl" name="role" defaultValue={u?.role ?? "SALES_REP"} className="input">{STAFF_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></div>
                <Field name="password" label={u ? "New password (leave empty to keep)" : "Initial password"} type="password" hint="Min. 8 characters with letters and numbers. Changing it signs the user out." />
                <Check name="isActive" label="Active" defaultChecked={u?.isActive ?? true} />
                <button className="btn-primary btn-sm">Save</button>
              </form>
            </Section>
          )}
        </div>
      ) : (
        <form action={savePermissions} className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Permission</th>{STAFF_ROLES.map((r) => <th key={r} className="text-center text-[11px]">{ROLE_LABEL[r]}</th>)}</tr></thead>
            <tbody>
              {(Object.entries(PERMISSIONS) as [Permission, string][]).map(([p, label]) => (
                <tr key={p}>
                  <td className="text-sm">{label}<span className="block font-mono text-[11px] text-slate-400">{p}</span></td>
                  {STAFF_ROLES.map((r) => (
                    <td key={r} className="text-center">
                      {r === "SUPER_ADMIN" ? <span aria-label="Always granted">✓</span> : <input type="checkbox" name={`${r}:${p}`} defaultChecked={roleHas(r, p)} aria-label={`${ROLE_LABEL[r]}: ${label}`} />}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex gap-2 p-3">
            <button className="btn-primary btn-sm">Save permissions</button>
            <button formAction={resetPermissions} className="btn-ghost btn-sm">Reset to defaults</button>
          </div>
        </form>
      )}
    </div>
  );
}
