import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { AccessError, OperationError } from "@/server/security/errors";

export async function requireCurrentTenantStay(
  db: Pick<Prisma.TransactionClient, "tenancy">,
  tenantId: string,
) {
  const stay = await db.tenancy.findFirst({
    where: {
      tenantId,
      endedAt: null,
      actualCheckoutDate: null,
      lifecycle: { not: "CHECKED_OUT" },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, propertyId: true, lifecycle: true },
  });
  if (!stay)
    throw new OperationError("No current stay is available for this account.");
  return stay;
}

export async function requireOwnedTenantStay(
  db: Pick<Prisma.TransactionClient, "tenancy">,
  tenantId: string,
  tenancyId: string,
) {
  const stay = await db.tenancy.findFirst({
    where: { id: tenancyId, tenantId },
    select: { id: true, propertyId: true, lifecycle: true },
  });
  if (!stay) throw new AccessError(404);
  return stay;
}
