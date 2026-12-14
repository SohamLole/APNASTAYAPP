import "dotenv/config";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, expect, it, vi } from "vitest";
import {
  publicFixtureDb,
  createPublicFixtures,
} from "../helpers/public-listings";
import { getDb } from "@/database/client";
import {
  getPropertyDetails,
  searchPublicProperties,
  getSearchOptions,
} from "@/server/repositories/public-properties";
import { parseSearch } from "@/domain/discovery/search";
import { getPartnerProperty } from "@/server/repositories/partner-properties";
import { getAuth } from "@/server/auth/auth";
import { POST } from "@/app/api/auth/[...all]/route";
import { seedDevelopmentFixtures } from "@/server/services/development/fixtures";
import { requirePortal, getPrincipal } from "@/server/authorization/guards";
import {
  getOwnTenancy,
  getAssignedTenancy,
  getCorporateBillingResponsibilities,
} from "@/server/repositories/tenancies";

const context = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => context.headers }));
let db: ReturnType<typeof publicFixtureDb>;
let fixture: Awaited<ReturnType<typeof createPublicFixtures>>;
let partnerPropertyId: string;
let roomId: string;
beforeAll(async () => {
  db = publicFixtureDb();
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.APP_URL = "http://localhost:3000";
  process.env.APNASTAY_DEV_LOGIN_ENABLED = "true";
  execFileSync(
    process.execPath,
    [path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"],
    { env: process.env, stdio: "pipe" },
  );
  await seedDevelopmentFixtures(db);
  await seedDevelopmentFixtures(db);
  fixture = await createPublicFixtures(db);
  const p = await db.property.findUniqueOrThrow({
    where: { code: `${fixture.prefix}-partner-0` },
    include: { roomTypes: { include: { rooms: true } } },
  });
  partnerPropertyId = p.id;
  roomId = p.roomTypes[0].rooms[0].id;
});
afterAll(async () => {
  if (fixture) await fixture.cleanup();
  // Disposable test database only, validated by publicFixtureDb before any writes.
  if (db) {
    await db.$executeRawUnsafe(
      'TRUNCATE "User", "Property", "PartnerOrganization", "CorporateAccount", "AuditEvent", "RateLimitBucket" CASCADE',
    );
    await db.$disconnect();
  }
  await getDb().$disconnect();
  delete process.env.APNASTAY_DEV_LOGIN_ENABLED;
});
it("keeps private addresses/rules/media and all operational IDs out of public DTOs", async () => {
  await db.propertyRule.create({
    data: {
      propertyId: partnerPropertyId,
      title: "PRIVATE RULE",
      description: "PRIVATE NOTE",
    },
  });
  await db.propertyMedia.create({
    data: {
      propertyId: partnerPropertyId,
      storageKey: "private/source.jpg",
      altText: "PRIVATE MEDIA",
    },
  });
  const result = await getPropertyDetails(`${fixture.prefix}-partner-0`);
  expect(result?.fullAddress).toBeNull();
  expect(JSON.stringify(result)).not.toMatch(
    /PRIVATE|"propertyId"|"roomId"|"bedCode"|"partnerOrganizationId"|"legalName"|"tenant|"billing|"subscription|"audit/i,
  );
  expect(result?.offerings[0]).toMatchObject({
    availableBeds: 1,
    configuredBeds: 2,
    monthlyRentPaise: "1234567",
    depositPaise: "2000000",
  });
  await db.property.update({
    where: { id: partnerPropertyId },
    data: { showFullAddressPublicly: true },
  });
  expect(
    (await getPropertyDetails(`${fixture.prefix}-partner-0`))?.fullAddress,
  ).toContain("PRIVATE TEST STREET ADDRESS");
  await db.property.update({
    where: { id: partnerPropertyId },
    data: { showFullAddressPublicly: false },
  });
});
it.each(["OCCUPIED", "RESERVED", "UNAVAILABLE", "MAINTENANCE"] as const)(
  "excludes %s beds from availability",
  async (status) => {
    const bed = await db.bed.findFirstOrThrow({
      where: { roomId, bedCode: "A" },
    });
    let cleanup: (() => Promise<void>) | undefined;
    if (status === "OCCUPIED" || status === "RESERVED") {
      const room = await db.room.findUniqueOrThrow({
        where: { id: roomId },
        include: { roomType: true },
      });
      const user = await db.user.create({
        data: {
          name: "FICTIONAL occupancy test",
          email: `${randomUUID()}@example.invalid`,
          tenantProfile: {
            create: {
              tenancies: {
                create: {
                  propertyId: partnerPropertyId,
                  startedAt: status === "OCCUPIED" ? new Date() : null,
                },
              },
            },
          },
        },
        include: { tenantProfile: { include: { tenancies: true } } },
      });
      const tenancyId = user.tenantProfile!.tenancies[0].id;
      if (status === "OCCUPIED")
        await db.bedAssignment.create({
          data: { tenancyId, bedId: bed.id, startsOn: new Date() },
        });
      else
        await db.booking.create({
          data: {
            tenancyId,
            propertyId: partnerPropertyId,
            roomTypeId: room.roomTypeId,
            bedId: bed.id,
            plannedCheckIn: new Date(),
            status: "CONFIRMED",
            createdBy: user.id,
          },
        });
      cleanup = async () => {
        await db.bedAssignment.deleteMany({ where: { tenancyId } });
        await db.booking.deleteMany({ where: { tenancyId } });
        await db.tenancy.delete({ where: { id: tenancyId } });
        await db.tenantProfile.delete({
          where: { id: user.tenantProfile!.id },
        });
        await db.user.delete({ where: { id: user.id } });
      };
    } else await db.bed.update({ where: { id: bed.id }, data: { status } });
    expect(
      (await getPropertyDetails(`${fixture.prefix}-partner-0`))?.availableBeds,
    ).toBe(0);
    expect(
      (await getPropertyDetails(`${fixture.prefix}-partner-0`))
        ?.startingRentPaise,
    ).toBeNull();
    if (cleanup) await cleanup();
    await db.bed.update({ where: { id: bed.id }, data: { status: "VACANT" } });
  },
);
it("excludes inactive properties, buildings, private rooms and maintenance rooms", async () => {
  for (const data of [
    { status: "MAINTENANCE" as const },
    { isPublic: false },
  ]) {
    await db.room.update({ where: { id: roomId }, data });
    expect(
      (await getPropertyDetails(`${fixture.prefix}-partner-0`))?.availableBeds,
    ).toBe(0);
    await db.room.update({
      where: { id: roomId },
      data: { status: "ACTIVE", isPublic: true },
    });
  }
  await db.building.updateMany({
    where: { propertyId: partnerPropertyId },
    data: { status: "INACTIVE" },
  });
  expect(
    (await getPropertyDetails(`${fixture.prefix}-partner-0`))?.availableBeds,
  ).toBe(0);
  await db.building.updateMany({
    where: { propertyId: partnerPropertyId },
    data: { status: "ACTIVE" },
  });
  await db.property.update({
    where: { id: partnerPropertyId },
    data: { status: "INACTIVE" },
  });
  expect(await getPropertyDetails(`${fixture.prefix}-partner-0`)).toBeNull();
  await db.property.update({
    where: { id: partnerPropertyId },
    data: { status: "ACTIVE" },
  });
});
it("enforces capacity, scope, money and APNASTAY-only Admin assignment in PostgreSQL", async () => {
  await expect(
    db.bed.create({ data: { roomId, bedCode: "EXCESS" } }),
  ).rejects.toThrow();
  await expect(
    db.room.update({ where: { id: roomId }, data: { capacity: 1 } }),
  ).rejects.toThrow();
  await expect(
    db.room.update({ where: { id: roomId }, data: { monthlyRentPaise: 0n } }),
  ).rejects.toThrow();
  const user = await db.user.findUniqueOrThrow({
    where: { email: "dev-2@example.invalid" },
  });
  await expect(
    db.propertyAdminAssignment.update({
      where: { userId: user.id },
      data: { propertyId: partnerPropertyId },
    }),
  ).rejects.toThrow();
  await expect(
    db.propertyAdminAssignment.update({
      where: { userId: user.id },
      data: { propertyId: partnerPropertyId, ownershipType: "PARTNER" },
    }),
  ).rejects.toThrow();
  const assignment = await db.propertyAdminAssignment.findUniqueOrThrow({
    where: { userId: user.id },
  });
  await expect(
    db.property.update({
      where: { id: assignment.propertyId },
      data: {
        ownershipType: "PARTNER",
        partnerOrganizationId: fixture.partner.id,
      },
    }),
  ).rejects.toThrow();
  const foreign = await db.roomType.create({
    data: {
      propertyId: fixture.property.id,
      slug: "test-double",
      name: "Test double",
      sharingCapacity: 2,
    },
  });
  await expect(
    db.room.update({ where: { id: roomId }, data: { roomTypeId: foreign.id } }),
  ).rejects.toThrow();
});
it("uses price precedence and keeps incompatible prices in separate offerings", async () => {
  await db.room.update({
    where: { id: roomId },
    data: { monthlyRentPaise: 1300000n },
  });
  await db.bed.updateMany({
    where: { roomId, bedCode: "A" },
    data: { rentOverridePaise: 1400001n },
  });
  const result = await getPropertyDetails(`${fixture.prefix}-partner-0`);
  expect(result?.startingRentPaise).toBe("1400001");
  expect(result?.offerings).toHaveLength(2);
  await db.room.update({
    where: { id: roomId },
    data: { monthlyRentPaise: null },
  });
  await db.bed.updateMany({
    where: { roomId },
    data: { rentOverridePaise: null },
  });
});
it("filters exact budgets, actual sharing, location and AND amenities with bounded pages", async () => {
  const result = await searchPublicProperties(
    parseSearch({
      location: "Test Residence Beta",
      minRent: "12345.67",
      maxRent: "12345.67",
      sharing: "double",
      available: "true",
    }),
  );
  expect(result.properties.map((p) => p.slug)).toEqual([
    `${fixture.prefix}-partner-0`,
  ]);
  expect(
    (
      await searchPublicProperties(
        parseSearch({ location: "Test Residence Beta", maxRent: "12345.66" }),
      )
    ).total,
  ).toBe(0);
  const options = await getSearchOptions();
  expect(options.sharing.some((s) => s.slug === "double")).toBe(true);
  const matches = await searchPublicProperties(
    parseSearch({ amenities: "wifi,ac" }),
  );
  expect(
    matches.properties.every((p) =>
      ["wifi", "ac"].every((slug) => p.amenities?.some((a) => a.slug === slug)),
    ),
  ).toBe(true);
  const first = await searchPublicProperties(
    parseSearch({ sort: "price-asc" }),
  );
  const second = await searchPublicProperties(
    parseSearch({ sort: "price-asc", page: "2" }),
  );
  expect(first.properties).toHaveLength(9);
  expect(second.properties.length).toBeGreaterThan(0);
  expect(
    first.properties.some((p) =>
      second.properties.some((other) => p.slug === other.slug),
    ),
  ).toBe(false);
});
let client = 1;
async function login(alias: string, password = alias) {
  const response = await POST(
    new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "content-type": "application/json",
        "x-forwarded-for": `198.51.100.${client++}`,
      },
      body: JSON.stringify({ email: alias, password }),
    }),
    { params: Promise.resolve({ all: ["sign-in", "email"] }) },
  );
  context.headers = new Headers({
    cookie: response.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  });
  return response;
}
it.each([
  ["1", "super-admin"],
  ["2", "admin"],
  ["3", "tenant"],
  ["4", "partner"],
  ["5", "corporate"],
] as const)(
  "%s creates a real %s session and preserves route boundaries",
  async (alias, portal) => {
    const response = await login(alias);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(
      await getAuth().api.getSession({ headers: context.headers }),
    ).toBeTruthy();
    await expect(requirePortal(portal)).resolves.toBeTruthy();
    for (const other of [
      "super-admin",
      "admin",
      "tenant",
      "partner",
      "corporate",
    ] as const)
      if (other !== portal)
        await expect(requirePortal(other)).rejects.toThrow();
    if (alias === "2") {
      expect(
        await db.propertyAdminAssignment.count({
          where: { userId: (await getPrincipal())!.id },
        }),
      ).toBe(1);
      await expect(getAssignedTenancy(randomUUID())).rejects.toThrow();
    }
    if (alias === "3")
      await expect(getOwnTenancy(randomUUID())).rejects.toThrow();
    if (alias === "4") {
      const own = await db.property.findMany({
        where: {
          partnerOrganization: {
            memberships: { some: { userId: (await getPrincipal())!.id } },
          },
        },
      });
      expect(own.length).toBeGreaterThan(1);
      for (const p of own)
        await expect(getPartnerProperty(p.id)).resolves.toHaveProperty(
          "id",
          p.id,
        );
      await expect(getPartnerProperty(partnerPropertyId)).rejects.toThrow();
    }
    if (alias === "5") {
      const principal = (await getPrincipal())!;
      expect(
        JSON.stringify(
          await getCorporateBillingResponsibilities(
            principal.corporateMemberships[0].corporateAccountId,
          ),
        ),
      ).not.toMatch(/tenantId|email|identity|phone|Dev Tenant/);
    }
  },
);
it("invalid aliases fail, disabled login fails and suspended fixtures cannot authenticate", async () => {
  expect((await login("1", "2")).status).toBe(401);
  expect((await login("9")).status).toBe(401);
  process.env.APNASTAY_DEV_LOGIN_ENABLED = "false";
  expect((await login("1")).status).toBe(401);
  process.env.APNASTAY_DEV_LOGIN_ENABLED = "true";
  await db.user.update({
    where: { email: "dev-1@example.invalid" },
    data: { status: "SUSPENDED" },
  });
  expect((await login("1")).status).toBe(401);
});
