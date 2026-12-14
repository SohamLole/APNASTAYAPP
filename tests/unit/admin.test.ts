import { operationSchema } from "@/server/services/administration/admin-operation-schema";
import { expect, it } from "vitest";
import {
  bookingTransitions,
  canChangeBooking,
  occupancy,
  businessToday,
} from "@/domain/admin/domain";
import { propertyAdmin, type Principal } from "@/server/authorization/policy";
it("calculates occupancy from all authoritative states and excludes blocked capacity", () => {
  expect(
    occupancy([
      "OCCUPIED",
      "OCCUPIED",
      "VACANT",
      "RESERVED",
      "MAINTENANCE",
      "UNAVAILABLE",
    ]),
  ).toEqual({
    OCCUPIED: 2,
    VACANT: 1,
    RESERVED: 1,
    MAINTENANCE: 1,
    UNAVAILABLE: 1,
    total: 6,
    operational: 4,
    percent: 50,
  });
  expect(occupancy([]).percent).toBe(0);
  expect(occupancy(["MAINTENANCE"]).operational).toBe(0);
});
it("restricts the entire booking state matrix", () => {
  const valid = new Set([
    "PENDING:CONFIRMED",
    "PENDING:CANCELLED",
    "PENDING:EXPIRED",
    "CONFIRMED:CHECKED_IN",
    "CONFIRMED:CANCELLED",
    "CONFIRMED:EXPIRED",
    "CHECKED_IN:CHECKED_OUT",
  ]);
  for (const from of Object.keys(
    bookingTransitions,
  ) as (keyof typeof bookingTransitions)[])
    for (const to of Object.keys(
      bookingTransitions,
    ) as (keyof typeof bookingTransitions)[])
      expect(canChangeBooking(from, to)).toBe(valid.has(`${from}:${to}`));
});
it("rejects property scope, derived status and money mass assignment", () => {
  const input = {
    action: "bed.save",
    roomId: "adcba000-0000-4000-a000-000000000001",
    bedCode: "A",
    sortOrder: 0,
    status: "VACANT",
  };
  expect(operationSchema.safeParse(input).success).toBe(true);
  for (const fields of [
    { propertyId: input.roomId },
    { createdBy: input.roomId },
    { status: "OCCUPIED" },
    { status: "RESERVED" },
    { password: "anything" },
  ])
    expect(operationSchema.safeParse({ ...input, ...fields }).success).toBe(
      false,
    );
});
it("uses Kolkata business days around UTC midnight", () => {
  expect(businessToday(new Date("2026-09-11T18:29:59Z"))).toBe("2026-09-11");
  expect(businessToday(new Date("2026-09-11T18:30:00Z"))).toBe("2026-09-12");
});
it("accepts an explicitly assigned partner Property Admin for downstream subscription checks", () => {
  const principal: Principal = {
    id: "admin",
    name: "Fictional",
    status: "ENABLED",
    emailVerified: true,
    internalRole: "PROPERTY_ADMIN",
    assignment: {
      propertyId: "partner",
      property: { name: "Partner", ownershipType: "PARTNER" },
    },
    tenantProfile: null,
    partnerMemberships: [],
    corporateMemberships: [],
  };
  expect(propertyAdmin(principal)).toMatchObject({
    userId: "admin",
    assignedPropertyId: "partner",
    ownershipType: "PARTNER",
  });
});
