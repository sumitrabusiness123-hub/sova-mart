import type { Prisma } from "@prisma/client";
import { can, type Viewer } from "@/lib/auth";

/** Staff without "customers.all" (e.g. sales reps) only see customers assigned to them. */
export function customerScope(v: Viewer): Prisma.CustomerWhereInput {
  return can(v, "customers.all") ? {} : { assignedRepId: v.user?.id ?? "__none__" };
}
