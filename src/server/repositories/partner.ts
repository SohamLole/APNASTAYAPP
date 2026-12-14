import "server-only";
import { z } from "zod";
import { getDb } from "@/database/client";
import { AccessError } from "@/server/security/errors";
import { partnerActor } from "@/server/services/partners/scope";

export async function partnerWorkspace() {
  const actor = await partnerActor();
  const organization = await getDb().partnerOrganization.findUnique({
    where: { id: actor.organizationId },
    select: {
      id: true,
      brandName: true,
      legalName: true,
      businessEmail: true,
      billingEmail: true,
      phone: true,
      addressLine1: true,
      addressLine2: true,
      city: true,
      state: true,
      postalCode: true,
      authorizedRepresentative: true,
      status: true,
      properties: {
        where: {
          ownershipType: "PARTNER",
          ...(process.env.NODE_ENV === "production"
            ? { isDevelopmentFixture: false }
            : {}),
        },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          name: true,
          code: true,
          status: true,
          subscriptionTenantLimit: true,
          city: true,
          locality: true,
          _count: {
            select: {
              admins: true,
              tenancies: {
                where: {
                  lifecycle: { notIn: ["CHECKED_OUT", "SUSPENDED"] },
                },
              },
            },
          },
          admins: {
            orderBy: { createdAt: "asc" },
            select: {
              id: true,
              createdAt: true,
              user: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  status: true,
                  invitations: {
                    where: { kind: "PROPERTY_ADMIN" },
                    orderBy: { createdAt: "desc" },
                    take: 1,
                    select: {
                      id: true,
                      consumedAt: true,
                      revokedAt: true,
                      expiresAt: true,
                    },
                  },
                },
              },
            },
          },
          publicListing: {
            select: { id: true, slug: true, listingStatus: true },
          },
        },
      },
      subscription: {
        include: {
          plan: true,
          requestedPlan: true,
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
      },
      memberships: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          role: true,
          createdAt: true,
          user: { select: { name: true, email: true, status: true } },
        },
      },
    },
  });
  if (!organization) throw new AccessError(404);
  const account = await getDb().user.findUniqueOrThrow({
    where: { id: actor.id },
    select: { name: true, email: true, emailVerified: true },
  });
  return { actor, organization, account };
}

export async function partnerPropertyDetail(input: string) {
  const actor = await partnerActor();
  const id = z.uuid().parse(input);
  const property = await getDb().property.findFirst({
    where: {
      id,
      ownershipType: "PARTNER",
      partnerOrganizationId: actor.organizationId,
      ...(process.env.NODE_ENV === "production"
        ? { isDevelopmentFixture: false }
        : {}),
    },
    select: {
      id: true,
      name: true,
      code: true,
      status: true,
      addressLine1: true,
      addressLine2: true,
      locality: true,
      city: true,
      state: true,
      postalCode: true,
      locationUrl: true,
      showFullAddressPublicly: true,
      subscriptionTenantLimit: true,
      layoutConfiguredAt: true,
      publicListing: {
        select: {
          slug: true,
          listingStatus: true,
          publicLocationLabel: true,
          shortDescription: true,
          description: true,
        },
      },
      roomTypes: {
        select: {
          id: true,
          slug: true,
          name: true,
          sharingCapacity: true,
          monthlyRentPaise: true,
          dailyRentPaise: true,
          depositPaise: true,
          maintenancePaise: true,
          partnerAvailableBeds: true,
          partnerTotalBeds: true,
          rooms: { select: { id: true }, take: 1 },
        },
        orderBy: { name: "asc" },
      },
      buildings: {
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          name: true,
          code: true,
          floors: {
            orderBy: [{ sortOrder: "asc" }, { number: "asc" }],
            select: {
              id: true,
              name: true,
              number: true,
              rooms: {
                orderBy: { name: "asc" },
                select: {
                  id: true,
                  name: true,
                  kind: true,
                  capacity: true,
                  status: true,
                  monthlyRentPaise: true,
                  dailyRentPaise: true,
                  depositPaise: true,
                  maintenancePaise: true,
                  beds: {
                    orderBy: { sortOrder: "asc" },
                    select: { id: true, bedCode: true, status: true },
                  },
                },
              },
            },
          },
        },
      },
      amenities: { select: { amenityId: true } },
      rules: {
        where: { isPublic: true },
        select: { id: true, title: true, description: true },
        orderBy: { id: "asc" },
      },
      media: {
        select: {
          id: true,
          storageKey: true,
          altText: true,
          category: true,
          isCover: true,
        },
        orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }],
      },
    },
  });
  if (!property) throw new AccessError(404);
  const [amenities, subscription] = await Promise.all([
    getDb().amenity.findMany({
      select: { id: true, name: true, category: true },
      orderBy: { name: "asc" },
    }),
    getDb().partnerSubscription.findUnique({
      where: { organizationId: actor.organizationId },
      select: { status: true, startedAt: true, currentPeriodEnd: true },
    }),
  ]);
  return { property, amenities, subscription, actor };
}

export async function availablePartnerPlans() {
  return getDb().subscriptionPlan.findMany({
    where: { status: "ACTIVE" },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

export async function partnerManagementOverview() {
  const actor = await partnerActor();
  if (actor.serviceMode !== "MANAGEMENT") throw new AccessError(403);
  const properties = await getDb().property.findMany({
    where: {
      ownershipType: "PARTNER",
      partnerOrganizationId: actor.organizationId,
      ...(process.env.NODE_ENV === "production"
        ? { isDevelopmentFixture: false }
        : {}),
    },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      code: true,
      subscriptionTenantLimit: true,
      tenancies: {
        where: { lifecycle: { notIn: ["CHECKED_OUT", "SUSPENDED"] } },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          lifecycle: true,
          expectedCheckIn: true,
          expectedCheckoutDate: true,
          tenant: {
            select: {
              user: { select: { name: true, email: true, status: true } },
            },
          },
          bedAssignments: {
            where: { endsOn: null },
            take: 1,
            select: {
              bed: {
                select: {
                  bedCode: true,
                  room: { select: { name: true, kind: true } },
                },
              },
            },
          },
        },
      },
      _count: {
        select: {
          admins: true,
          bookings: true,
          invoices: true,
          payments: true,
          expenses: true,
          notices: true,
          documents: true,
          operationalRequests: {
            where: {
              status: {
                notIn: [
                  "CLOSED",
                  "CANCELLED",
                  "REJECTED",
                  "COMPLETED",
                  "RESOLVED",
                ],
              },
            },
          },
        },
      },
    },
  });
  return { actor, properties };
}
