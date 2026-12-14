import "server-only";
import { getDb } from "@/database/client";
import { requireSuperAdmin } from "@/server/authorization/guards";
export async function superAdminSubscriptions() {
  await requireSuperAdmin();
  const [subscriptions, plans] = await Promise.all([
    getDb().partnerSubscription.findMany({
      where:
        process.env.NODE_ENV === "production"
          ? {
              organization: {
                memberships: {
                  some: { user: { isDevelopmentFixture: false } },
                },
              },
            }
          : {},
      orderBy: { createdAt: "desc" },
      include: {
        plan: true,
        requestedPlan: true,
        organization: {
          select: {
            id: true,
            brandName: true,
            legalName: true,
            status: true,
            properties: {
              where: {
                ownershipType: "PARTNER",
                ...(process.env.NODE_ENV === "production"
                  ? { isDevelopmentFixture: false }
                  : {}),
              },
              select: {
                id: true,
                name: true,
                subscriptionTenantLimit: true,
                publicListing: { select: { listingStatus: true } },
              },
            },
          },
        },
        events: {
          orderBy: { createdAt: "desc" },
          take: 30,
          select: {
            id: true,
            type: true,
            source: true,
            fromStatus: true,
            toStatus: true,
            fromPlanCode: true,
            toPlanCode: true,
            note: true,
            createdAt: true,
          },
        },
      },
    }),
    getDb().subscriptionPlan.findMany({
      where: { status: "ACTIVE" },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, code: true, publishedListingLimit: true },
    }),
  ]);
  return { subscriptions, plans };
}
