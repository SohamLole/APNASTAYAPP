import "server-only";
import { z } from "zod";
import { getDb } from "@/database/client";
import {
  requirePropertyAdmin,
  requireTenant,
  requireCorporateMembership,
} from "@/server/authorization/guards";
import { AccessError } from "@/server/security/errors";

const idSchema = z.uuid();

export async function listAssignedTenancies() {
  const scope = await requirePropertyAdmin();
  return getDb().tenancy.findMany({
    where: { propertyId: scope.assignedPropertyId },
    select: {
      id: true,
      lifecycle: true,
      expectedCheckIn: true,
      tenant: { select: { user: { select: { name: true } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export async function getAssignedTenancy(resourceId: string) {
  const scope = await requirePropertyAdmin();
  const id = idSchema.parse(resourceId);
  const stay = await getDb().tenancy.findFirst({
    where: { id, propertyId: scope.assignedPropertyId },
    select: {
      id: true,
      propertyId: true,
      lifecycle: true,
      expectedCheckIn: true,
    },
  });
  if (!stay) throw new AccessError(404);
  return stay;
}

export async function getOwnTenancy(resourceId: string) {
  const scope = await requireTenant();
  const id = idSchema.parse(resourceId);
  const stay = await getDb().tenancy.findFirst({
    where: { id, tenantId: scope.tenantId },
    select: {
      id: true,
      lifecycle: true,
      expectedCheckIn: true,
      property: { select: { name: true } },
    },
  });
  if (!stay) throw new AccessError(404);
  return stay;
}

// Intentionally a billing projection; never return a joined TenantProfile/User.
export async function getCorporateBillingResponsibilities(accountId: string) {
  const scope = await requireCorporateMembership(idSchema.parse(accountId));
  const rows = await getDb().tenancyBillingResponsibility.findMany({
    where: { billingAccount: { corporateAccountId: scope.corporateAccountId } },
    select: {
      id: true,
      employeeReference: true,
      monthlyAmountPaise: true,
      currency: true,
      validFrom: true,
      validUntil: true,
      tenancy: { select: { property: { select: { name: true } } } },
    },
    take: 100,
  });
  return rows.map((row) => ({
    ...row,
    monthlyAmountPaise: row.monthlyAmountPaise.toString(),
  }));
}
