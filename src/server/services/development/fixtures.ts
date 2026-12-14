import "server-only";
import { seedDevelopmentFinance } from "./finance";
import { seedPropertyWorkflows } from "./workflows";
import { createHash } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  developmentLoginEnabled,
  developmentPassword,
} from "@/server/auth/development";
import { hashPassword } from "@/server/auth/password";
import { seedAdminOperations } from "./operations";
import { seedTenantPortal } from "./tenant";
import { seedSuperAdminFixtures } from "./super-admin";

const id = (key: string) => {
  const h = createHash("sha256")
    .update(`apnastay-dev-fixture:${key}`)
    .digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
export async function seedDevelopmentFixtures(db: PrismaClient) {
  if (!developmentLoginEnabled())
    throw new Error(
      "Development seed requires development/test mode, loopback APP_URL and APNASTAY_DEV_LOGIN_ENABLED=true.",
    );
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    !/_(dev|test)$/.test(url.pathname)
  )
    throw new Error(
      "Development fixtures require a local database ending in _dev or _test.",
    );
  const passwords = await Promise.all(
    ["1", "2", "3", "4", "5"].map((alias) =>
      hashPassword(developmentPassword(alias)),
    ),
  );
  await db.$transaction(
    async (tx) => {
      for (const [index, name] of [
        "Dev Super Admin",
        "Dev Property Admin",
        "Dev Tenant",
        "Dev Partner Owner",
        "Dev Corporate Finance User",
      ].entries()) {
        const alias = String(index + 1),
          email = `dev-${alias}@example.invalid`,
          userId = id(`user-${alias}`);
        const existing = await tx.user.findUnique({
          where: { email },
          select: { id: true, isDevelopmentFixture: true },
        });
        if (
          existing &&
          (!existing.isDevelopmentFixture || existing.id !== userId)
        )
          throw new Error("Refusing to replace a non-fixture identity.");
        const data = {
          name,
          email,
          emailVerified: true,
          status: "ENABLED" as const,
          isDevelopmentFixture: true,
          internalRole:
            index === 0
              ? ("SUPER_ADMIN" as const)
              : index === 1
                ? ("PROPERTY_ADMIN" as const)
                : ("NONE" as const),
        };
        await tx.user.upsert({
          where: { id: userId },
          create: { id: userId, ...data },
          update: data,
        });
        await tx.account.upsert({
          where: {
            providerId_accountId: {
              providerId: "credential",
              accountId: userId,
            },
          },
          create: {
            userId,
            accountId: userId,
            providerId: "credential",
            password: passwords[index],
          },
          update: { password: passwords[index] },
        });
      }
      const partnerId = id("partner");
      await tx.partnerOrganization.upsert({
        where: { id: partnerId },
        create: {
          id: partnerId,
          brandName: "DEV Partner PGs",
          legalName: "DEV Partner Organization",
          businessEmail: "dev-partner@example.invalid",
          billingEmail: "dev-partner@example.invalid",
          phone: "+919000000004",
          city: "Pune",
          state: "Maharashtra",
          authorizedRepresentative: "Dev Partner Owner",
          status: "ACTIVE",
        },
        update: {},
      });
      const developmentPlan = await tx.subscriptionPlan.findUniqueOrThrow({
        where: { code: "GROWTH_MONTHLY" },
      });
      const priorDevelopmentSubscription =
        await tx.partnerSubscription.findUnique({
          where: { organizationId: partnerId },
          select: { id: true },
        });
      const developmentSubscription = await tx.partnerSubscription.upsert({
        where: { organizationId: partnerId },
        create: {
          id: id("partner-subscription"),
          organizationId: partnerId,
          planId: developmentPlan.id,
          status: "ACTIVE",
          paymentState: "MANUALLY_ACTIVATED",
          startedAt: new Date(),
          currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
        },
        update: {},
      });
      if (!(await tx.subscriptionEvent.findUnique({ where: { id: id("partner-subscription-activation") }, select: { id: true } }))) {
        await tx.subscriptionEvent.create({ data: {
          id: id("partner-subscription-activation"),
          subscriptionId: developmentSubscription.id,
          actorId: id("user-1"),
          type: "ACTIVATED",
          source: "SYSTEM",
          toStatus: "ACTIVE",
          toPlanCode: developmentPlan.code,
          note: "Development fixture manual activation; no gateway payment.",
        } });
      }
      await tx.partnerMembership.upsert({
        where: {
          userId_organizationId: {
            userId: id("user-4"),
            organizationId: partnerId,
          },
        },
        create: {
          userId: id("user-4"),
          organizationId: partnerId,
          role: "OWNER",
        },
        update: {},
      });
      const corporateId = id("corporate");
      await tx.corporateAccount.upsert({
        where: { id: corporateId },
        create: {
          id: corporateId,
          legalName: "DEV Corporate Account",
          status: "ACTIVE",
        },
        update: {},
      });
      await tx.corporateMembership.upsert({
        where: {
          userId_corporateAccountId: {
            userId: id("user-5"),
            corporateAccountId: corporateId,
          },
        },
        create: {
          userId: id("user-5"),
          corporateAccountId: corporateId,
          role: "FINANCE",
        },
        update: {},
      });
      const amenityNames = [
        ["wifi", "WiFi", "Utilities"],
        ["ac", "AC", "Comfort"],
        ["housekeeping", "Housekeeping", "Services"],
        ["security", "Security", "Safety"],
        ["kitchen", "Kitchen", "Common spaces"],
        ["parking", "Parking", "Utilities"],
      ];
      for (const [slug, name, category] of amenityNames)
        await tx.amenity.upsert({
          where: { slug },
          create: { slug, name, category },
          update: {},
        });
      for (let index = 0; index < 12; index++) {
        const propertyId = id(`property-${index}`),
          code = `DEV-RESIDENCE-${index}`,
          partner = index % 3 === 1;
        const locality = ["Baner", "Wakad", "Kharadi", "Hinjawadi"][index % 4];
        const name = `DEV ${partner ? "Partner" : "APNASTAY"} ${locality} ${Math.floor(index / 4) + 1}`;
        const existing = await tx.property.findUnique({
          where: { code },
          select: { id: true, isDevelopmentFixture: true },
        });
        if (
          existing &&
          (!existing.isDevelopmentFixture || existing.id !== propertyId)
        )
          throw new Error("Refusing to replace a non-fixture property.");
        await tx.property.upsert({
          where: { id: propertyId },
          create: {
            id: propertyId,
            code,
            name,
            ownershipType: partner ? "PARTNER" : "APNASTAY",
            partnerOrganizationId: partner ? partnerId : null,
            isDevelopmentFixture: true,
            addressLine1: "PRIVATE DEV ADDRESS — DO NOT PUBLISH",
            locality,
            city: "Pune",
            state: "Maharashtra",
            postalCode: "411045",
          },
          update: {},
        });
        await tx.publicPropertyListing.upsert({
          where: { propertyId },
          create: {
            propertyId,
            slug: `dev-residence-${index}`,
            listingStatus:
              partner && index === 4
                ? "DRAFT"
                : partner && index === 7
                  ? "PAUSED"
                  : "PUBLISHED",
            publicLocationLabel: `${locality}, Pune`,
            shortDescription:
              "Fictional development residence for exploring room options and shared living.",
            description:
              "This is a fictional development property, created to exercise APNASTAY discovery.\n\nExplore the configured room types, monthly rents, amenities and house rules below. No real property or booking is offered by this fixture.",
          },
          update:
            !priorDevelopmentSubscription && partner && index === 4
              ? { listingStatus: "DRAFT" }
              : !priorDevelopmentSubscription && partner && index === 7
                ? { listingStatus: "PAUSED" }
                : {},
        });
        const buildingId = id(`building-${index}`),
          floorId = id(`floor-${index}`),
          typeId = id(`type-${index}`),
          roomId = id(`room-${index}`);
        const capacity = (index % 3) + 1;
        await tx.building.upsert({
          where: { id: buildingId },
          create: {
            id: buildingId,
            propertyId,
            code: "A",
            name: "Development building A",
          },
          update: {},
        });
        await tx.floor.upsert({
          where: { id: floorId },
          create: { id: floorId, buildingId, name: "First floor", number: 1 },
          update: {},
        });
        await tx.roomType.upsert({
          where: { id: typeId },
          create: {
            id: typeId,
            propertyId,
            slug: ["single", "double", "triple"][capacity - 1],
            name: ["Single", "Double Sharing", "Triple Sharing"][capacity - 1],
            sharingCapacity: capacity,
            monthlyRentPaise:
              index === 10 ? null : BigInt(800000 + index * 50000),
            depositPaise: 1000000n,
          },
          update: {},
        });
        await tx.room.upsert({
          where: { id: roomId },
          create: {
            id: roomId,
            floorId,
            roomTypeId: typeId,
            name: "101",
            capacity,
            isPublic: true,
          },
          update: {},
        });
        for (let b = 0; b < capacity; b++)
          await tx.bed.upsert({
            where: { id: id(`bed-${index}-${b}`) },
            create: {
              id: id(`bed-${index}-${b}`),
              roomId,
              bedCode: `B${b + 1}`,
              status:
                index === 0 || index === 3
                  ? "UNAVAILABLE"
                  : index === 5
                    ? "MAINTENANCE"
                    : "VACANT",
              sortOrder: b,
            },
            update: {},
          });
        for (const [a, [slug]] of amenityNames.entries())
          if (a === 0 || (a + index) % 2 === 0) {
            const amenity = await tx.amenity.findUniqueOrThrow({
              where: { slug },
            });
            await tx.propertyAmenity.upsert({
              where: {
                propertyId_amenityId: { propertyId, amenityId: amenity.id },
              },
              create: { propertyId, amenityId: amenity.id },
              update: {},
            });
          }
        await tx.propertyRule.upsert({
          where: { id: id(`rule-${index}`) },
          create: {
            id: id(`rule-${index}`),
            propertyId,
            title: "Respect shared spaces",
            description:
              "Keep common areas clean and be considerate of other residents.",
            isPublic: true,
          },
          update: {},
        });
      }
      await tx.propertyAdminAssignment.upsert({
        where: { userId: id("user-2") },
        create: { userId: id("user-2"), propertyId: id("property-0") },
        update: {},
      });
      await seedSuperAdminFixtures(tx, id);
      await tx.tenantProfile.upsert({
        where: { userId: id("user-3") },
        create: { id: id("tenant"), userId: id("user-3") },
        update: {},
      });
      await tx.tenancy.upsert({
        where: { id: id("tenancy") },
        create: {
          id: id("tenancy"),
          tenantId: id("tenant"),
          propertyId: id("property-0"),
          lifecycle: "IDENTITY_PENDING",
          payerType: "SPLIT",
        },
        update: {},
      });
      for (const company of [true, false]) {
        const accountId = id(company ? "company-billing" : "tenant-billing");
        await tx.billingAccount.upsert({
          where: { id: accountId },
          create: {
            id: accountId,
            ...(company
              ? { corporateAccountId: corporateId }
              : { tenantId: id("tenant") }),
          },
          update: {},
        });
        await tx.tenancyBillingResponsibility.upsert({
          where: { id: id(`responsibility-${company}`) },
          create: {
            id: id(`responsibility-${company}`),
            tenancyId: id("tenancy"),
            billingAccountId: accountId,
            monthlyAmountPaise: company ? 480000n : 320000n,
            validFrom: new Date("2026-09-01T00:00:00Z"),
          },
          update: {},
        });
      }
      await seedAdminOperations(tx, id);
      await seedDevelopmentFinance(tx, id);
      await seedPropertyWorkflows(tx, id);
      await seedTenantPortal(tx, id);
    },
    { timeout: 60000 },
  );
}
