import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";

// This helper lives only under tests. It cannot seed the application database.
export function publicFixtureDb() {
  const url = process.env.TEST_DATABASE_URL;
  if (
    !url ||
    !new URL(url).pathname.endsWith("_test") ||
    url === process.env.DATABASE_URL
  )
    throw new Error(
      "Public fixtures require a separate disposable test database.",
    );
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}

export async function createPublicFixtures(db: PrismaClient) {
  const prefix = `test-${randomUUID()}`;
  const property = await db.property.create({
    data: { name: "Test Residence Alpha", code: prefix },
  });
  const partner = await db.partnerOrganization.create({
    data: {
      legalName: "FICTIONAL PRIVATE PARTNER LEGAL NAME",
      status: "ACTIVE",
    },
  });
  const plan = await db.subscriptionPlan.create({
    data: {
      code: `plan-${randomUUID().slice(0, 30)}`,
      name: "Fictional automated-test plan",
      billingInterval: "MONTHLY",
      pricePaise: 100n,
      publishedListingLimit: 10,
    },
  });
  await db.partnerSubscription.create({
    data: {
      organizationId: partner.id,
      planId: plan.id,
      status: "ACTIVE",
      paymentState: "MANUALLY_ACTIVATED",
      startedAt: new Date("2026-01-01T00:00:00Z"),
      currentPeriodEnd: new Date("2099-01-01T00:00:00Z"),
    },
  });
  const common = {
    listingStatus: "PUBLISHED" as const,
    createdAt: new Date("2026-01-01T00:00:00Z"),
  };
  await db.publicPropertyListing.create({
    data: {
      ...common,
      slug: `${prefix}-alpha`,
      propertyId: property.id,
      shortDescription: "Fictional listing for automated testing only.",
    },
  });
  for (const [index, label] of [
    "Beta",
    "Gamma",
    "Delta",
    "Epsilon",
    "Zeta",
    "Eta",
  ].entries()) {
    const physical = await db.property.create({
      data: {
        name: `Test Residence ${label}`,
        code: `${prefix}-partner-${index}`,
        ownershipType: "PARTNER",
        partnerOrganizationId: partner.id,
        locality: "Baner",
        city: "Pune",
        state: "Maharashtra",
        addressLine1: "PRIVATE TEST STREET ADDRESS",
      },
    });
    if (index === 0) {
      const building = await db.building.create({
        data: {
          propertyId: physical.id,
          code: "A",
          name: "Test building",
          floors: { create: { name: "First", number: 1 } },
        },
        include: { floors: true },
      });
      const type = await db.roomType.create({
        data: {
          propertyId: physical.id,
          slug: "double",
          name: "Double Sharing",
          sharingCapacity: 2,
          monthlyRentPaise: 1234567n,
          depositPaise: 2000000n,
        },
      });
      await db.room.create({
        data: {
          floorId: building.floors[0].id,
          roomTypeId: type.id,
          capacity: 2,
          name: "101",
          isPublic: true,
          beds: {
            create: [
              { bedCode: "A", status: "VACANT" },
              { bedCode: "B", status: "UNAVAILABLE" },
            ],
          },
        },
      });
    }
    await db.publicPropertyListing.create({
      data: {
        ...common,
        slug: `${prefix}-partner-${index}`,
        propertyId: physical.id,
        publicLocationLabel: "Fictional test neighbourhood",
        startingRentPaise: index === 0 ? 1234567n : null,
        coverImagePath:
          index === 1 ? "/properties/missing-test-image.webp" : null,
      },
    });
  }
  for (const listingStatus of ["DRAFT", "PAUSED", "ARCHIVED"] as const) {
    const physical = await db.property.create({
      data: {
        name: `PRIVATE TEST ${listingStatus}`,
        code: `${prefix}-${listingStatus}`,
        ownershipType: "PARTNER",
        partnerOrganizationId: partner.id,
      },
    });
    await db.publicPropertyListing.create({
      data: {
        slug: `${prefix}-${listingStatus.toLowerCase()}`,
        listingStatus,
        propertyId: physical.id,
      },
    });
  }
  return {
    prefix,
    property,
    partner,
    async cleanup() {
      const scope = {
        propertyId: {
          in: (
            await db.property.findMany({
              where: { code: { startsWith: prefix } },
              select: { id: true },
            })
          ).map((p) => p.id),
        },
      };
      await db.bed.deleteMany({ where: { room: { roomType: scope } } });
      await db.room.deleteMany({ where: { roomType: scope } });
      await db.floor.deleteMany({ where: { building: scope } });
      await db.building.deleteMany({ where: scope });
      await db.roomType.deleteMany({ where: scope });
      await db.propertyMedia.deleteMany({ where: scope });
      await db.propertyRule.deleteMany({ where: scope });
      await db.propertyAmenity.deleteMany({ where: scope });
      await db.publicPropertyListing.deleteMany({
        where: { slug: { startsWith: prefix } },
      });
      await db.property.deleteMany({ where: { code: { startsWith: prefix } } });
      await db.partnerSubscription.delete({
        where: { organizationId: partner.id },
      });
      await db.partnerOrganization.delete({ where: { id: partner.id } });
      await db.subscriptionPlan.delete({ where: { id: plan.id } });
    },
  };
}
