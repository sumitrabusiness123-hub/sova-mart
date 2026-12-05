import type { Role } from "@prisma/client";

export const PERMISSIONS = {
  "dashboard.view": "View dashboard",
  "products.view": "View products",
  "products.edit": "Create & edit products",
  "products.delete": "Delete products",
  "products.import": "Import / export products",
  "products.cost": "See purchase price & profit",
  "catalogues.view": "View catalogues",
  "catalogues.edit": "Create & edit catalogues",
  "categories.edit": "Manage categories & brands",
  "customers.view": "View customers",
  "customers.all": "See all customers (not only assigned)",
  "customers.edit": "Edit customers",
  "customers.approve": "Approve / reject customers",
  "pricing.edit": "Manage pricing, groups & promotions",
  "orders.view": "View orders",
  "orders.edit": "Update orders & status",
  "quotations.edit": "Manage quotations",
  "enquiries.manage": "Manage enquiries",
  "inventory.view": "View inventory",
  "inventory.edit": "Stock entries & warehouses",
  "payments.view": "View payments & ledgers",
  "payments.edit": "Record payments & refunds",
  "whatsapp.manage": "WhatsApp settings & messages",
  "reports.view": "Reports & exports",
  "analytics.view": "Buyer analytics & follow-ups",
  "resellers.manage": "Manage resellers",
  "design.edit": "Website design & pages",
  "seo.edit": "SEO settings",
  "settings.edit": "General settings",
  "users.manage": "Users & roles",
  "audit.view": "Audit & error logs",
  "backup.run": "Download backups",
} as const;
export type Permission = keyof typeof PERMISSIONS;

export const STAFF_ROLES: Role[] = ["SUPER_ADMIN", "ADMIN", "CATALOGUE_MANAGER", "SALES_MANAGER", "SALES_REP", "INVENTORY_MANAGER", "ACCOUNTANT"];
export const ROLE_LABEL: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin", ADMIN: "Admin", CATALOGUE_MANAGER: "Catalogue Manager", SALES_MANAGER: "Sales Manager",
  SALES_REP: "Sales Representative", INVENTORY_MANAGER: "Inventory Manager", ACCOUNTANT: "Accountant",
  CUSTOMER: "Wholesale Customer", RESELLER: "Reseller",
};

const ALL = Object.keys(PERMISSIONS) as Permission[];
export const DEFAULT_ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  SUPER_ADMIN: ALL,
  ADMIN: ALL.filter((p) => p !== "users.manage" && p !== "backup.run"),
  CATALOGUE_MANAGER: ["dashboard.view", "products.view", "products.edit", "products.import", "catalogues.view", "catalogues.edit", "categories.edit", "inventory.view", "design.edit", "seo.edit"],
  SALES_MANAGER: ["dashboard.view", "products.view", "catalogues.view", "catalogues.edit", "customers.view", "customers.all", "customers.edit", "customers.approve", "pricing.edit", "orders.view", "orders.edit", "quotations.edit", "enquiries.manage", "inventory.view", "payments.view", "whatsapp.manage", "reports.view", "analytics.view", "resellers.manage"],
  SALES_REP: ["dashboard.view", "products.view", "catalogues.view", "customers.view", "customers.edit", "orders.view", "orders.edit", "quotations.edit", "enquiries.manage", "inventory.view", "whatsapp.manage", "analytics.view"],
  INVENTORY_MANAGER: ["dashboard.view", "products.view", "products.cost", "inventory.view", "inventory.edit", "orders.view", "reports.view"],
  ACCOUNTANT: ["dashboard.view", "orders.view", "payments.view", "payments.edit", "customers.view", "customers.all", "reports.view", "products.cost"],
  CUSTOMER: [],
  RESELLER: [],
};

export function isStaff(role: Role): boolean {
  return STAFF_ROLES.includes(role);
}
