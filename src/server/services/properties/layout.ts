import "server-only";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { propertyLayoutUnitSchema } from "@/domain/partner/schemas";

// Layout creation can contain hundreds of rooms. Keep database round trips
// proportional to tables/batches rather than rooms and individual beds.
export const propertyCreationTransactionOptions = { timeout: 30_000 };

export async function createPropertyLayout(
  tx: Prisma.TransactionClient,
  propertyId: string,
  buildingId: string,
  units: z.output<typeof propertyLayoutUnitSchema>[],
  isPublic: boolean,
) {
  const floors = new Map<
    number,
    Prisma.FloorCreateManyInput & { id: string }
  >();
  const roomTypes: Prisma.RoomTypeCreateManyInput[] = [];
  const rooms: Prisma.RoomCreateManyInput[] = [];
  let beds: Prisma.BedCreateManyInput[] = [];
  for (const [index, unit] of units.entries()) {
    let floor = floors.get(unit.floorNumber);
    if (!floor) {
      floor = {
        id: randomUUID(),
        buildingId,
        name: unit.floorName,
        number: unit.floorNumber,
        sortOrder: unit.floorNumber,
      };
      floors.set(unit.floorNumber, floor);
    }
    const roomTypeId = randomUUID();
    const roomId = randomUUID();
    const slugBase =
      unit.unitName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 68) || `unit-${index + 1}`;
    const prices = {
      monthlyRentPaise: unit.monthlyRent,
      dailyRentPaise: unit.dailyRent,
      depositPaise: unit.deposit,
      maintenancePaise: unit.maintenance,
    };
    roomTypes.push({
      id: roomTypeId,
      propertyId,
      slug: `${slugBase}-${index + 1}`,
      name: `${unit.unitName} ${unit.kind === "FLAT" ? "flat" : "room"}`,
      sharingCapacity: unit.bedCodes.length,
      ...prices,
    });
    rooms.push({
      id: roomId,
      floorId: floor.id,
      roomTypeId,
      name: unit.unitName,
      kind: unit.kind,
      capacity: unit.bedCodes.length,
      status: "ACTIVE",
      isPublic,
      ...prices,
    });
    beds.push(
      ...unit.bedCodes.map((bedCode, sortOrder) => ({
        roomId,
        bedCode,
        sortOrder,
        status: "VACANT" as const,
      })),
    );
  }
  await tx.floor.createMany({ data: [...floors.values()] });
  await tx.roomType.createMany({ data: roomTypes });
  await tx.room.createMany({ data: rooms });
  // Bound parameter counts even for the maximum supported layout.
  while (beds.length) {
    await tx.bed.createMany({ data: beds.slice(0, 1000) });
    beds = beds.slice(1000);
  }
}
