import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { businessToday, dateValue } from "@/domain/admin/domain";
import { createToken, hashToken } from "@/server/security/tokens";
import { developmentLoginEnabled } from "@/server/auth/development";
// Called only inside the existing guarded, explicit development seed transaction.
export async function seedAdminOperations(
  tx: Prisma.TransactionClient,
  id: (key: string) => string,
) {
  if (!developmentLoginEnabled())
    throw new Error("Development fixtures unavailable.");
  const propertyId = id("property-0"),
    today = dateValue(businessToday());
  const day = (offset: number) => new Date(today.getTime() + offset * 86400000);
  const buildingB = await tx.building.upsert({
    where: { id: id("admin-building-b") },
    create: {
      id: id("admin-building-b"),
      propertyId,
      code: "B",
      name: "Development building B",
      sortOrder: 1,
    },
    update: {},
  });
  const floor2 = await tx.floor.upsert({
    where: { id: id("admin-floor-2") },
    create: {
      id: id("admin-floor-2"),
      buildingId: id("building-0"),
      number: 2,
      name: "Second floor",
      sortOrder: 1,
    },
    update: {},
  });
  const floorB = await tx.floor.upsert({
    where: { id: id("admin-floor-b") },
    create: {
      id: id("admin-floor-b"),
      buildingId: buildingB.id,
      number: 1,
      name: "First floor",
    },
    update: {},
  });
  for (const capacity of [2, 3])
    await tx.roomType.upsert({
      where: { id: id(`admin-type-${capacity}`) },
      create: {
        id: id(`admin-type-${capacity}`),
        propertyId,
        slug: capacity === 2 ? "double" : "triple",
        name: capacity === 2 ? "Double Sharing" : "Triple Sharing",
        sharingCapacity: capacity,
        monthlyRentPaise: capacity === 2 ? 950000n : 800000n,
        depositPaise: 1000000n,
      },
      update: {},
    });
  for (const [name, floorId, capacity] of [
    ["102", id("floor-0"), 2],
    ["103", id("floor-0"), 3],
    ["201", floor2.id, 1],
    ["202", floor2.id, 2],
    ["301", floorB.id, 1],
  ] as const) {
    const roomId = id(`admin-room-${name}`);
    await tx.room.upsert({
      where: { id: roomId },
      create: {
        id: roomId,
        floorId,
        name,
        capacity,
        roomTypeId:
          capacity === 1 ? id("type-0") : id(`admin-type-${capacity}`),
        isPublic: true,
      },
      update: {},
    });
    for (let i = 0; i < capacity; i++)
      await tx.bed.upsert({
        where: { id: id(`admin-bed-${name}-${i}`) },
        create: {
          id: id(`admin-bed-${name}-${i}`),
          roomId,
          bedCode: String.fromCharCode(65 + i),
          sortOrder: i,
          status:
            name === "103" && i === 1
              ? "MAINTENANCE"
              : name === "103" && i === 2
                ? "UNAVAILABLE"
                : "VACANT",
        },
        update: {},
      });
  }
  // Activate the existing fictional resident's operational stay without claiming identity verification.
  const existing = await tx.tenancy.findUniqueOrThrow({
    where: { id: id("tenancy") },
    select: { startedAt: true, bedAssignments: { select: { id: true } } },
  });
  if (!existing.startedAt && !existing.bedAssignments.length) {
    await tx.bed.update({
      where: { id: id("bed-0-0") },
      data: { status: "VACANT" },
    });
    await tx.tenancy.update({
      where: { id: id("tenancy") },
      data: {
        lifecycle: "ACTIVE",
        startedAt: day(-20),
        actualCheckInDate: day(-20),
        expectedCheckoutDate: today,
      },
    });
    await tx.bedAssignment.create({
      data: {
        tenancyId: id("tenancy"),
        bedId: id("bed-0-0"),
        startsOn: day(-20),
      },
    });
  }
  for (const [key, name, active, arrival, bedKey] of [
    ["mira", "DEV Resident Mira", true, -10, "admin-bed-201-0"],
    ["kabir", "DEV Resident Kabir", false, 0, "admin-bed-102-1"],
    ["ishan", "DEV Resident Ishan", false, 3, "admin-bed-202-1"],
    ["tara", "DEV Resident Tara", false, 2, null],
  ] as const) {
    const userId = id(`admin-user-${key}`),
      tenantId = id(`admin-tenant-${key}`),
      tenancyId = id(`admin-stay-${key}`),
      invited = key === "tara";
    await tx.user.upsert({
      where: { id: userId },
      create: {
        id: userId,
        name,
        email: `dev-resident-${key}@example.invalid`,
        isDevelopmentFixture: true,
        status: invited ? "INVITED" : "ENABLED",
        emailVerified: !invited,
      },
      update: {},
    });
    await tx.tenantProfile.upsert({
      where: { id: tenantId },
      create: { id: tenantId, userId },
      update: {},
    });
    await tx.tenancy.upsert({
      where: { id: tenancyId },
      create: {
        id: tenancyId,
        tenantId,
        propertyId,
        lifecycle: active ? "ACTIVE" : invited ? "INVITED" : "IDENTITY_PENDING",
        expectedCheckIn: day(arrival),
        expectedCheckoutDate: day(active ? 4 : 30),
        ...(active
          ? { startedAt: day(arrival), actualCheckInDate: day(arrival) }
          : {}),
      },
      update: {},
    });
    if (active) {
      await tx.bedAssignment.upsert({
        where: { id: id(`admin-assignment-${key}`) },
        create: {
          id: id(`admin-assignment-${key}`),
          tenancyId,
          bedId: id(bedKey!),
          startsOn: day(arrival),
        },
        update: {},
      });
    } else {
      await tx.booking.upsert({
        where: { id: id(`admin-booking-${key}`) },
        create: {
          id: id(`admin-booking-${key}`),
          tenancyId,
          propertyId,
          roomTypeId: id("admin-type-2"),
          bedId: bedKey ? id(bedKey) : null,
          status: invited ? "PENDING" : "CONFIRMED",
          plannedCheckIn: day(arrival),
          expectedCheckoutDate: day(30),
          createdBy: id("user-2"),
        },
        update: {},
      });
    }
    if (invited)
      await tx.invitation.upsert({
        where: { id: id(`admin-invitation-${key}`) },
        create: {
          id: id(`admin-invitation-${key}`),
          userId,
          issuerId: id("user-2"),
          propertyId,
          kind: "TENANT",
          email: `dev-resident-${key}@example.invalid`,
          tokenHash: hashToken(createToken()),
          expiresAt: day(1),
        },
        update: {},
      });
  }
}
