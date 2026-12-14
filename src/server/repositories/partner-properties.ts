import "server-only";
import { getDb } from "@/database/client";
import { requireAuthenticatedUser } from "@/server/authorization/guards";
import { AccessError } from "@/server/security/errors";
export async function getPartnerProperty(propertyId: string) {
  const actor = await requireAuthenticatedUser();
  const property = await getDb().property.findFirst({
    where: {
      id: propertyId,
      ownershipType: "PARTNER",
      partnerOrganization: {
        status: { not: "SUSPENDED" },
        memberships: {
          some: {
            userId: actor.id,
            user: { status: "ENABLED", emailVerified: true },
          },
        },
      },
    },
    select: { id: true, name: true, code: true, status: true },
  });
  if (!property) throw new AccessError(403);
  return property;
}
