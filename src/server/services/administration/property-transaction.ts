import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/database/client";
import { AccessError, OperationError } from "@/server/security/errors";
import { requirePropertyAdmin } from "@/server/authorization/guards";

export type AdminScope = Awaited<ReturnType<typeof requirePropertyAdmin>>;
export async function adminTransaction<T>(
  scope: AdminScope,
  work: (tx: Prisma.TransactionClient, propertyId: string) => Promise<T>,
  conflictMessage = "This change conflicts with an existing record. Refresh availability and check for duplicate codes or an active stay.",
) {
  try {
    return await getDb().$transaction(
      async (tx) => {
        // One property lock orders inventory/reservation/check-in writes. Fresh READ COMMITTED
        // statements after the lock see the winner's committed state. Membership/role locks
        // prevent revocation while a mutation is in flight.
        await tx.$queryRaw`SELECT id FROM "Property" WHERE id = ${scope.assignedPropertyId} FOR UPDATE`;
        const grants = await tx.$queryRaw<{ propertyId: string }[]>`
        SELECT a."propertyId" FROM "PropertyAdminAssignment" a
        JOIN "User" u ON u.id = a."userId" JOIN "Property" p ON p.id = a."propertyId"
        LEFT JOIN "PartnerOrganization" po ON po.id = p."partnerOrganizationId"
        LEFT JOIN "PartnerSubscription" ps ON ps."organizationId" = po.id
        WHERE a."userId" = ${scope.userId} AND a."propertyId" = ${scope.assignedPropertyId}
        AND u.status = 'ENABLED' AND u."emailVerified" AND u."internalRole" = 'PROPERTY_ADMIN'
        AND (
          p."ownershipType" = 'APNASTAY'
          OR (
            p."ownershipType" = 'PARTNER'
            AND p.status = 'ACTIVE'
            AND po.status <> 'SUSPENDED'
            AND ps.status = 'ACTIVE'
            AND ps."startedAt" <= NOW()
            AND ps."currentPeriodEnd" > NOW()
          )
        )
        AND (${process.env.NODE_ENV !== "production"} OR (NOT u."isDevelopmentFixture" AND NOT p."isDevelopmentFixture"))
        FOR SHARE OF a, u`;
        if (!grants.length) throw new AccessError(403);
        return work(tx, grants[0].propertyId);
      },
      { timeout: 15000 },
    );
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      ["P2002", "P2003", "P2004", "P2010", "P2034"].includes(String(error.code))
    )
      throw new OperationError(conflictMessage);
    throw error;
  }
}
