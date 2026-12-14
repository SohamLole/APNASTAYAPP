import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/database/client";
import { AccessError } from "@/server/security/errors";
import { requireAuthenticatedUser } from "@/server/authorization/guards";

export async function partnerActor(role?: "OWNER") {
  const actor = await requireAuthenticatedUser();
  if (
    actor.internalRole !== "NONE" ||
    actor.tenantProfile ||
    actor.corporateMemberships.length
  )
    throw new AccessError(403);
  const member = await getDb().partnerMembership.findFirst({
    where: {
      userId: actor.id,
      organization: { status: { not: "SUSPENDED" } },
      ...(role ? { role } : {}),
    },
    select: {
      organizationId: true,
      role: true,
      organization: { select: { serviceMode: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  if (!member) throw new AccessError(403);
  return {
    id: actor.id,
    organizationId: member.organizationId,
    role: member.role,
    serviceMode: member.organization.serviceMode,
  };
}

export async function assertPartner(
  tx: Prisma.TransactionClient,
  actorId: string,
  role?: "OWNER",
  managementOnly = false,
) {
  const member = await tx.partnerMembership.findFirst({
    where: {
      userId: actorId,
      ...(role ? { role } : {}),
      organization: { status: { not: "SUSPENDED" } },
      user: {
        internalRole: "NONE",
        status: "ENABLED",
        emailVerified: true,
        tenantProfile: null,
        corporateMemberships: { none: {} },
      },
    },
    select: {
      organizationId: true,
      organization: { select: { serviceMode: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  if (
    !member ||
    (managementOnly && member.organization.serviceMode !== "MANAGEMENT")
  )
    throw new AccessError(403);
  return member.organizationId;
}

export async function assertPartnerProperty(
  tx: Prisma.TransactionClient,
  propertyId: string,
  organizationId: string,
) {
  const property = await tx.property.findFirst({
    where: {
      id: propertyId,
      ownershipType: "PARTNER",
      partnerOrganizationId: organizationId,
    },
    select: { id: true, status: true, partnerOrganizationId: true },
  });
  if (!property) throw new AccessError(404);
  return property;
}
