import { describe, expect, it } from "vitest";
import { partnerPropertyCreateSchema } from "@/domain/partner/schemas";
import { propertyCreateSchema } from "@/domain/super-admin/schemas";

const amenityId = "91000000-0000-4000-8000-000000000001";
const units = [0, 1, 2].map((floorNumber) => ({
  floorName: floorNumber === 0 ? "Ground floor" : `Floor ${floorNumber}`,
  floorNumber,
  unitName: "Room 01",
  kind: "ROOM" as const,
  monthlyRent: "10000",
  dailyRent: "500",
  deposit: "10000",
  maintenance: "0",
  bedCodes: ["ROOM-01-B1", "ROOM-01-B2"],
}));

describe("property setup schemas", () => {
  it("accepts amenities, a location link and copied floor layouts for owners", () => {
    const result = partnerPropertyCreateSchema.safeParse({
      name: "Fictional Residency",
      addressLine1: null,
      addressLine2: null,
      locality: "Koramangala",
      city: "Bengaluru",
      state: "Karnataka",
      postalCode: "560034",
      locationUrl: "https://maps.app.goo.gl/example",
      showFullAddressPublicly: false,
      subscriptionTenantLimit: 50,
      status: "ACTIVE",
      buildingName: "Main building",
      buildingCode: "MAIN",
      amenityIds: [amenityId],
      units,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.units).toHaveLength(3);
      expect(result.data.amenityIds).toEqual([amenityId]);
    }
  });

  it("accepts the same creation options for Super Admin", () => {
    expect(
      propertyCreateSchema.safeParse({
        name: "APNASTAY Fictional",
        code: "AS-FICTIONAL",
        addressLine1: null,
        addressLine2: null,
        locality: null,
        city: "Bengaluru",
        state: "Karnataka",
        postalCode: null,
        locationUrl: "https://www.google.com/maps?q=12.9,77.6",
        timeZone: "Asia/Kolkata",
        proration: "FULL_MONTH",
        dueDay: 5,
        buildingName: "Main building",
        buildingCode: "MAIN",
        amenityIds: [amenityId],
        units,
      }).success,
    ).toBe(true);
  });

  it("rejects non-http location links", () => {
    const result = partnerPropertyCreateSchema.safeParse({
      name: "Fictional Residency",
      locationUrl: "javascript:alert(1)",
      showFullAddressPublicly: false,
      subscriptionTenantLimit: 50,
      status: "ACTIVE",
      buildingName: "Main building",
      buildingCode: "MAIN",
      units: [units[0]],
    });
    expect(result.success).toBe(false);
  });
});
