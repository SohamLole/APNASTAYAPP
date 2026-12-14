import "dotenv/config";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { beforeAll, afterAll, expect, it, vi } from "vitest";
import {
  publicFixtureDb,
  createPublicFixtures,
} from "../helpers/public-listings";
import {
  getHomepagePublicProperties,
  getPublishedProperty,
  getPropertyDetails,
  HOMEPAGE_PROPERTY_LIMIT,
} from "@/server/repositories/public-properties";
import { getDb } from "@/database/client";
import {
  listEnquiries,
  updateEnquiryStatus,
} from "@/server/repositories/enquiries";
import { submitPropertyEnquiry } from "@/server/agents/lead-intake";
import { findPgMatches } from "@/server/agents/pg-discovery-visits";

const owner = vi.hoisted(() => ({
  id: "",
  organizationId: "",
  serviceMode: "LISTING_ONLY",
}));
vi.mock("@/server/services/partners/scope", () => ({
  partnerActor: async () => owner,
}));

let db: ReturnType<typeof publicFixtureDb>;
let fixture: Awaited<ReturnType<typeof createPublicFixtures>>;
beforeAll(async () => {
  db = publicFixtureDb();
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  execFileSync(
    process.execPath,
    [path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"],
    {
      env: {
        ...process.env,
        DATABASE_URL_UNPOOLED: process.env.TEST_DATABASE_URL,
      },
      stdio: "pipe",
    },
  );
  fixture = await createPublicFixtures(db);
});
afterAll(async () => {
  if (fixture) await fixture.cleanup();
  if (db) await db.$disconnect();
  await getDb().$disconnect();
});

it.each(["draft", "paused", "archived"])(
  "excludes %s in homepage and direct reads",
  async (status) => {
    expect(
      await getPublishedProperty(`${fixture.prefix}-${status}`),
    ).toBeNull();
    expect(
      (await getHomepagePublicProperties()).some((p) =>
        p.slug.endsWith(`-${status}`),
      ),
    ).toBe(false);
  },
);
it("publishes only the deliberate public projection, with exact nullable data", async () => {
  const result = await getPublishedProperty(`${fixture.prefix}-alpha`);
  expect(result).toEqual({
    slug: `${fixture.prefix}-alpha`,
    name: "Test Residence Alpha",
    ownership: "APNASTAY",
    publicLocationLabel: null,
    shortDescription: "Fictional listing for automated testing only.",
    coverImagePath: null,
    startingRentPaise: null,
    currency: "INR",
    availableBeds: 0,
    sharingTypes: [],
    amenities: [],
  });
  expect(JSON.stringify(result)).not.toMatch(
    /propertyId|partnerOrganizationId|createdAt|updatedAt|admins|tenancies|code|rating|verification|legalName/,
  );
});
it("partner ownership never grants internal property access or implies verification", async () => {
  const result = await getPublishedProperty(`${fixture.prefix}-partner-0`);
  expect(result?.ownership).toBe("PARTNER");
  expect(result?.startingRentPaise).toBe("1234567");
  expect(result).not.toHaveProperty("verified");
  expect(result).not.toHaveProperty("rating");
  expect(result).not.toHaveProperty("partnerOrganization");
  expect(
    await db.property.count({ where: { name: "Test Residence Beta" } }),
  ).toBe(1);
});
it("missing local image becomes the placeholder, never an arbitrary remote fetch", async () => {
  expect(
    (await getPublishedProperty(`${fixture.prefix}-partner-1`))?.coverImagePath,
  ).toBeNull();
});
it("serves only this account's Cloudinary photo from a published PG", async () => {
  const previousCloudName = process.env.CLOUDINARY_CLOUD_NAME;
  process.env.CLOUDINARY_CLOUD_NAME = "apnastaytest";
  const slug = `${fixture.prefix}-partner-0`;
  const listing = await db.publicPropertyListing.findUniqueOrThrow({
    where: { slug },
  });
  const url = `https://res.cloudinary.com/apnastaytest/image/upload/v123/apnastay/properties/${listing.propertyId}-${randomUUID()}.jpg`;
  const photo = await db.propertyMedia.create({
    data: {
      propertyId: listing.propertyId,
      storageKey: url,
      altText: "Test room photograph",
      listingStatus: "PUBLISHED",
      isCover: true,
    },
  });
  try {
    expect((await getPublishedProperty(slug))?.coverImagePath).toBe(url);
    expect((await getPropertyDetails(slug))?.media).toEqual([
      { src: url, alt: "Test room photograph" },
    ]);
  } finally {
    await db.propertyMedia.delete({ where: { id: photo.id } });
    if (previousCloudName === undefined)
      delete process.env.CLOUDINARY_CLOUD_NAME;
    else process.env.CLOUDINARY_CLOUD_NAME = previousCloudName;
  }
});
it("limits and orders results deterministically without an ownership boost", async () => {
  const rows = await getHomepagePublicProperties();
  expect(rows).toHaveLength(HOMEPAGE_PROPERTY_LIMIT);
  expect(rows.map((p) => p.slug)).toEqual([
    `${fixture.prefix}-alpha`,
    ...[0, 1, 2, 3, 4].map((i) => `${fixture.prefix}-partner-${i}`),
  ]);
  expect(await getHomepagePublicProperties()).toEqual(rows);
});
it("does not publish an operational Property just because it exists", async () => {
  const row = await db.property.create({
    data: {
      code: `${fixture.prefix}-private`,
      name: "PRIVATE OPERATIONAL PROPERTY",
    },
  });
  try {
    expect(JSON.stringify(await getHomepagePublicProperties())).not.toContain(
      row.name,
    );
  } finally {
    await db.property.delete({ where: { id: row.id } });
  }
});
it("rejects duplicate or invalid slugs and unsafe publication data in PostgreSQL", async () => {
  const unlisted = await db.property.create({
    data: {
      code: `${fixture.prefix}-constraint-target`,
      name: "TEST CONSTRAINT TARGET",
    },
  });
  const base = {
    propertyId: unlisted.id,
    slug: `${fixture.prefix}-invalid`,
  };
  for (const data of [
    { ...base, slug: `${fixture.prefix}-alpha` },
    { ...base, slug: "../private" },
    { ...base, slug: "x".repeat(81) },
    { ...base, startingRentPaise: 0n },
    { ...base, startingRentPaise: -1n },
    { ...base, coverImagePath: "https://example.invalid/image.jpg" },
    { ...base, coverImagePath: "/properties/../secret.png" },
    { ...base, propertyId: fixture.property.id },
  ]) {
    await expect(db.publicPropertyListing.create({ data })).rejects.toThrow();
  }
});
it("new listing records default to draft and disappear immediately when paused", async () => {
  const draft = await db.publicPropertyListing.create({
    data: {
      slug: `${fixture.prefix}-default`,
      property: {
        create: {
          code: `${fixture.prefix}-default`,
          name: "TEST DEFAULT DRAFT",
          ownershipType: "PARTNER",
          partnerOrganizationId: fixture.partner.id,
        },
      },
    },
  });
  expect(draft.listingStatus).toBe("DRAFT");
  expect(await getPublishedProperty(draft.slug)).toBeNull();
  const slug = `${fixture.prefix}-partner-5`;
  await db.publicPropertyListing.update({
    where: { slug },
    data: { listingStatus: "PAUSED" },
  });
  expect(await getPublishedProperty(slug)).toBeNull();
});

it("matches the price of a currently available room at an eligible published PG", async () => {
  const slug = `${fixture.prefix}-partner-0`;
  const listing = await db.publicPropertyListing.findUniqueOrThrow({
    where: { slug },
  });
  const cheap = await db.roomType.create({
    data: {
      propertyId: listing.propertyId,
      slug: "cheap-sold-out",
      name: "Sold-out economy room",
      sharingCapacity: 1,
      monthlyRentPaise: 950000n,
      partnerAvailableBeds: 0,
      partnerTotalBeds: 1,
    },
  });
  const search = { location: "Baner", maxRent: "12345.67" };
  try {
    expect(await findPgMatches(search)).toMatchObject({
      status: "matches",
      total: 0,
    });
    await db.partnerOrganization.update({
      where: { id: fixture.partner.id },
      data: { serviceMode: "LISTING_ONLY" },
    });
    expect(await findPgMatches({ ...search, maxRent: "12000" })).toMatchObject({
      status: "matches",
      total: 0,
    });
    expect(await findPgMatches(search)).toMatchObject({
      status: "matches",
      properties: [
        expect.objectContaining({
          slug,
          room: { name: "Double Sharing", rentPaise: "1234567" },
        }),
      ],
    });
    expect(
      await findPgMatches({ ...search, moveIn: "2000-01-01" }),
    ).toMatchObject({ status: "invalid" });
    await db.publicPropertyListing.update({
      where: { slug },
      data: { listingStatus: "PAUSED" },
    });
    expect(await findPgMatches(search)).toMatchObject({
      status: "matches",
      total: 0,
    });
  } finally {
    await db.publicPropertyListing.update({
      where: { slug },
      data: { listingStatus: "PUBLISHED" },
    });
    await db.partnerOrganization.update({
      where: { id: fixture.partner.id },
      data: { serviceMode: "MANAGEMENT" },
    });
    await db.roomType.delete({ where: { id: cheap.id } });
  }
});

it("accepts enquiries for eligible listing-only PGs and keeps each inbox scoped to its owner", async () => {
  const slug = `${fixture.prefix}-partner-0`;
  const request = {
    slug,
    key: randomUUID(),
    name: "Fictional Guest",
    email: "guest@example.invalid",
    message: "Is a room available in January?",
  };
  const organizationId = fixture.partner.id;
  const listing = await db.publicPropertyListing.findUniqueOrThrow({
    where: { slug },
  });
  expect(
    await submitPropertyEnquiry(request).catch((error) => error.status),
  ).toBe(404);
  const account = await db.user.create({
    data: {
      name: "Fictional Listing Owner",
      email: `${fixture.prefix}-owner@example.invalid`,
      emailVerified: true,
      status: "ENABLED",
      partnerMemberships: { create: { organizationId, role: "OWNER" } },
    },
  });
  await db.partnerOrganization.update({
    where: { id: organizationId },
    data: { serviceMode: "LISTING_ONLY" },
  });
  try {
    expect((await getPropertyDetails(slug))?.acceptsEnquiries).toBe(true);
    await submitPropertyEnquiry(request);
    await submitPropertyEnquiry(request);
    owner.id = account.id;
    owner.organizationId = organizationId;
    const { enquiries } = await listEnquiries("partner", 1);
    expect(enquiries).toHaveLength(1);
    expect(enquiries[0]).toMatchObject({
      email: request.email,
      message: request.message,
      source: "WEBSITE",
      status: "NEW",
      isRepeat: false,
      availabilityEmailOptInAt: null,
      property: { name: "Test Residence Beta" },
    });
    await submitPropertyEnquiry({
      ...request,
      key: randomUUID(),
      email: request.email.toUpperCase(),
      message: "I would also like to ask about visits.",
    });
    expect(
      (await listEnquiries("partner", 1)).enquiries.map(
        (enquiry) => enquiry.isRepeat,
      ),
    ).toEqual([true, true]);
    owner.organizationId = randomUUID();
    expect((await listEnquiries("partner", 1)).enquiries).toEqual([]);
    await expect(
      updateEnquiryStatus({
        workspace: "partner",
        id: enquiries[0].id,
        expectedStatus: "NEW",
        status: "CONTACTED",
      }),
    ).rejects.toMatchObject({ status: 404 });
    await db.publicPropertyListing.update({
      where: { slug },
      data: { listingStatus: "PAUSED" },
    });
    await expect(
      submitPropertyEnquiry({ ...request, key: randomUUID() }),
    ).rejects.toMatchObject({ status: 404 });
  } finally {
    await db.partnerMembership.deleteMany({ where: { userId: account.id } });
    await db.user.delete({ where: { id: account.id } });
    await db.propertyEnquiry.deleteMany({
      where: { propertyId: listing.propertyId },
    });
    await db.publicPropertyListing.update({
      where: { slug },
      data: { listingStatus: "PUBLISHED" },
    });
    await db.partnerOrganization.update({
      where: { id: organizationId },
      data: { serviceMode: "MANAGEMENT" },
    });
  }
});
