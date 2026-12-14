import { beforeEach, describe, expect, it, vi } from "vitest";

const { transaction, partnerMode } = vi.hoisted(() => ({
  transaction: vi.fn(),
  partnerMode: { value: "MANAGEMENT" },
}));
vi.mock("@/database/client", () => ({
  getDb: () => ({ $transaction: transaction }),
}));
vi.mock("@/server/config/env", () => ({
  getEnv: () => ({ APP_URL: "https://example.invalid" }),
}));
vi.mock("@/server/authorization/guards", () => ({
  requireSuperAdmin: async () => ({
    id: "91000000-0000-4000-8000-000000000001",
  }),
  requireAuthenticatedUser: async () => ({
    id: "91000000-0000-4000-8000-000000000001",
  }),
}));
vi.mock("@/server/services/partners/scope", () => ({
  partnerActor: async () => ({
    id: "91000000-0000-4000-8000-000000000001",
    organizationId: "92000000-0000-4000-8000-000000000001",
    serviceMode: partnerMode.value,
  }),
  assertPartner: async () => "92000000-0000-4000-8000-000000000001",
  assertPartnerProperty: vi.fn(),
}));

import { POST as createOwned } from "@/app/api/super-admin/properties/route";
import { POST as updateOwned } from "@/app/api/super-admin/properties/[id]/route";
import { POST as createPartner } from "@/app/api/partner/properties/route";
import { POST as updatePartner } from "@/app/api/partner/properties/[id]/route";

const id = "91000000-0000-4000-8000-000000000001";
const prices = {
  monthlyRent: "10000.50",
  dailyRent: "500",
  deposit: "10000",
  maintenance: "0",
};
const unit = {
  floorName: "Ground floor",
  floorNumber: 0,
  unitName: "Room 01",
  kind: "ROOM",
  ...prices,
  bedCodes: ["B1", "B2"],
};
const property = {
  name: "Fictional Residency",
  buildingName: "Main building",
  buildingCode: "MAIN",
  units: [unit],
};
function request(body: unknown) {
  return new Request("https://example.invalid/api/properties", {
    method: "POST",
    headers: {
      Origin: "https://example.invalid",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

describe("property HTTP requests through real service validation", () => {
  beforeEach(() => {
    transaction.mockReset().mockResolvedValue({ id });
    partnerMode.value = "MANAGEMENT";
  });

  it("allows Super Admin creation with rupee amounts", async () => {
    const response = await createOwned(
      request({
        ...property,
        code: "AS-TEST",
        proration: "FULL_MONTH",
        dueDay: 5,
      }),
    );
    expect(response.status).toBe(201);
    expect(transaction).toHaveBeenCalledOnce();
  });

  it("allows partner creation with rupee amounts", async () => {
    const response = await createPartner(request(property));
    expect(response.status).toBe(201);
    expect(transaction).toHaveBeenCalledOnce();
  });

  it("uses listed beds as the capacity for a listing-only PG", async () => {
    partnerMode.value = "LISTING_ONLY";
    const tx = {
      $executeRaw: vi.fn(),
      amenity: { count: vi.fn().mockResolvedValue(0) },
      partnerSubscription: { findUnique: vi.fn().mockResolvedValue(null) },
      property: { create: vi.fn().mockResolvedValue({ id }) },
      building: { create: vi.fn().mockResolvedValue({ id }) },
      floor: { createMany: vi.fn() },
      roomType: { createMany: vi.fn() },
      room: { createMany: vi.fn() },
      bed: { createMany: vi.fn() },
      auditEvent: { create: vi.fn() },
    };
    transaction.mockImplementationOnce(async (work) => work(tx));
    expect((await createPartner(request(property))).status).toBe(201);
    expect(
      tx.property.create.mock.calls[0][0].data.subscriptionTenantLimit,
    ).toBe(2);
  });

  it("lets listing-only owners update only their own vacant bed availability", async () => {
    const body = {
      action: "listing-availability",
      bedId: id,
      status: "UNAVAILABLE",
    };
    expect(
      (await updatePartner(request(body), { params: Promise.resolve({ id }) }))
        .status,
    ).toBe(403);
    expect(transaction).not.toHaveBeenCalled();
    partnerMode.value = "LISTING_ONLY";
    const tx = {
      bed: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      auditEvent: { create: vi.fn() },
    };
    transaction.mockImplementationOnce(async (work) => work(tx));
    expect(
      (await updatePartner(request(body), { params: Promise.resolve({ id }) }))
        .status,
    ).toBe(200);
    expect(tx.bed.updateMany).toHaveBeenCalledWith({
      where: {
        id,
        status: "VACANT",
        room: {
          floor: {
            building: {
              property: {
                id,
                ownershipType: "PARTNER",
                partnerOrganizationId: "92000000-0000-4000-8000-000000000001",
                partnerOrganization: { serviceMode: "LISTING_ONLY" },
              },
            },
          },
        },
      },
      data: { status: "UNAVAILABLE" },
    });
  });

  it.each([
    ["ACTIVE", 0, "PUBLISHED"],
    ["ACTIVE", 1, "DRAFT"],
    ["PENDING", 0, "DRAFT"],
  ])(
    "creates a partner listing with subscription %s and %i slots used as %s",
    async (status, used, expected) => {
      const tx = {
        $executeRaw: vi.fn(),
        amenity: { count: vi.fn().mockResolvedValue(0) },
        partnerSubscription: {
          findUnique: vi.fn().mockResolvedValue({
            status,
            startedAt: new Date("2000-01-01"),
            currentPeriodEnd: new Date("2100-01-01"),
            plan: { publishedListingLimit: 1 },
          }),
        },
        publicPropertyListing: { count: vi.fn().mockResolvedValue(used) },
        property: { create: vi.fn().mockResolvedValue({ id }) },
        building: { create: vi.fn().mockResolvedValue({ id }) },
        floor: { createMany: vi.fn() },
        roomType: { createMany: vi.fn() },
        room: { createMany: vi.fn() },
        bed: { createMany: vi.fn() },
        auditEvent: { create: vi.fn() },
      };
      transaction.mockImplementationOnce(async (work) => work(tx));

      expect((await createPartner(request(property))).status).toBe(201);
      expect(
        tx.property.create.mock.calls[0][0].data.publicListing.create
          .listingStatus,
      ).toBe(expected);
    },
  );

  it("automatically lists a Super Admin PG and its rooms in the creation transaction", async () => {
    const tx = {
      user: { findFirst: vi.fn().mockResolvedValue({ id }) },
      amenity: { count: vi.fn().mockResolvedValue(0) },
      property: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id }),
      },
      building: { create: vi.fn().mockResolvedValue({ id }) },
      floor: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
      roomType: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
      room: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
      bed: { createMany: vi.fn().mockResolvedValue({ count: 2 }) },
      auditEvent: { create: vi.fn().mockResolvedValue({ id }) },
    };
    transaction.mockImplementationOnce(async (work) => work(tx));
    const response = await createOwned(
      request({
        ...property,
        code: "AS-TEST",
        addressLine1: "Private street address",
        locality: "Baner",
        city: "Pune",
        proration: "FULL_MONTH",
        dueDay: 5,
      }),
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id });
    expect(tx.property.create.mock.calls[0][0].data.publicListing).toEqual({
      create: {
        slug: expect.stringMatching(/^fictional-residency-[a-f0-9-]+$/),
        listingStatus: "PUBLISHED",
        publicLocationLabel: "Baner, Pune",
      },
    });
    expect(
      tx.property.create.mock.calls[0][0].data.showFullAddressPublicly,
    ).toBe(false);
    expect(tx.room.createMany.mock.calls[0][0].data[0]).toMatchObject({
      monthlyRentPaise: 1000050n,
      isPublic: true,
    });
    expect(tx.auditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "PROPERTY_CREATED",
        actorId: id,
        propertyId: id,
        metadata: { publicListing: "published" },
      }),
    });
    expect(transaction.mock.calls[0][1]).toEqual({ timeout: 30000 });
  });

  it.each([true, false, undefined])(
    "applies the owned listing setting %s when editing a property",
    async (publishListing) => {
      const tx = {
        user: { findFirst: vi.fn().mockResolvedValue({ id }) },
        property: {
          findFirst: vi.fn().mockResolvedValue({ id }),
          update: vi.fn().mockResolvedValue({ id }),
        },
        publicPropertyListing: { upsert: vi.fn(), updateMany: vi.fn() },
        auditEvent: { create: vi.fn() },
      };
      transaction.mockImplementationOnce(async (work) => work(tx));
      const response = await updateOwned(
        request({
          name: property.name,
          status: "ACTIVE",
          publishListing,
          showFullAddressPublicly: false,
          timeZone: "Asia/Kolkata",
          proration: "FULL_MONTH",
          dueDay: 5,
        }),
        { params: Promise.resolve({ id }) },
      );
      expect(response.status).toBe(200);
      if (publishListing === true) {
        expect(tx.publicPropertyListing.upsert).toHaveBeenCalledWith({
          where: { propertyId: id },
          create: expect.objectContaining({
            propertyId: id,
            listingStatus: "PUBLISHED",
          }),
          update: { listingStatus: "PUBLISHED" },
        });
        expect(tx.publicPropertyListing.updateMany).not.toHaveBeenCalled();
      } else if (publishListing === false) {
        expect(tx.publicPropertyListing.updateMany).toHaveBeenCalledWith({
          where: { propertyId: id, listingStatus: "PUBLISHED" },
          data: { listingStatus: "PAUSED" },
        });
        expect(tx.publicPropertyListing.upsert).not.toHaveBeenCalled();
      } else {
        expect(tx.publicPropertyListing.upsert).not.toHaveBeenCalled();
        expect(tx.publicPropertyListing.updateMany).not.toHaveBeenCalled();
      }
    },
  );

  it.each([
    { action: "room-pricing", roomId: id, kind: "ROOM", ...prices },
    { action: "layout-unit", buildingId: id, ...unit },
    {
      action: "offering",
      slug: "double",
      name: "Double room",
      sharingCapacity: 2,
      availableBeds: 2,
      totalBeds: 2,
      ...prices,
    },
  ])("allows $action through service validation", async (body) => {
    const response = await updatePartner(request(body), {
      params: Promise.resolve({ id }),
    });
    expect(response.status).toBe(body.action === "layout-unit" ? 201 : 200);
    expect(transaction).toHaveBeenCalledOnce();
  });

  it("rejects invalid amounts before opening a transaction", async () => {
    const response = await createPartner(
      request({
        ...property,
        units: [{ ...unit, monthlyRent: "invalid" }],
      }),
    );
    expect(response.status).toBe(400);
    expect(transaction).not.toHaveBeenCalled();
  });

  it("keeps rejecting unexpected property fields", async () => {
    const response = await createPartner(
      request({ ...property, ownershipType: "APNASTAY" }),
    );
    expect(response.status).toBe(400);
    expect(transaction).not.toHaveBeenCalled();
  });
});
