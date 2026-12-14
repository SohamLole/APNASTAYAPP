import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { createPropertyLayout } from "@/server/services/properties/layout";

function transaction() {
  return {
    floor: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    roomType: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    room: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    bed: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
  };
}
const unit = {
  floorName: "Ground floor",
  floorNumber: 0,
  unitName: "Room 01",
  kind: "ROOM" as const,
  monthlyRent: 1000050n,
  dailyRent: 50000n,
  deposit: 1000000n,
  maintenance: 0n,
  bedCodes: ["B1", "B2"],
};

describe("batched property layout creation", () => {
  it.each([true, false])(
    "preserves links, prices and public visibility (%s)",
    async (isPublic) => {
      const tx = transaction();
      await createPropertyLayout(
        tx as unknown as Prisma.TransactionClient,
        "property",
        "building",
        [
          unit,
          { ...unit, unitName: "Room 02" },
          { ...unit, floorNumber: 1, floorName: "First floor" },
        ],
        isPublic,
      );
      const floors = tx.floor.createMany.mock.calls[0][0].data;
      const roomTypes = tx.roomType.createMany.mock.calls[0][0].data;
      const rooms = tx.room.createMany.mock.calls[0][0].data;
      const beds = tx.bed.createMany.mock.calls[0][0].data;
      expect(floors).toHaveLength(2);
      expect(
        floors.every(
          (floor: { buildingId: string }) => floor.buildingId === "building",
        ),
      ).toBe(true);
      expect(rooms).toHaveLength(3);
      expect(new Set(rooms.map((room: { id: string }) => room.id)).size).toBe(
        3,
      );
      expect(rooms[0].floorId).toBe(floors[0].id);
      expect(rooms[1].floorId).toBe(floors[0].id);
      expect(rooms[2].floorId).toBe(floors[1].id);
      for (const [index, room] of rooms.entries()) {
        expect(room).toMatchObject({
          roomTypeId: roomTypes[index].id,
          monthlyRentPaise: 1000050n,
          depositPaise: 1000000n,
          dailyRentPaise: 50000n,
          maintenancePaise: 0n,
          capacity: 2,
          kind: "ROOM",
          isPublic,
        });
        expect(roomTypes[index]).toMatchObject({
          propertyId: "property",
          sharingCapacity: 2,
        });
        expect(
          beds.filter((bed: { roomId: string }) => bed.roomId === room.id),
        ).toEqual([
          { roomId: room.id, bedCode: "B1", sortOrder: 0, status: "VACANT" },
          { roomId: room.id, bedCode: "B2", sortOrder: 1, status: "VACANT" },
        ]);
      }
      expect(tx.floor.createMany).toHaveBeenCalledOnce();
      expect(tx.roomType.createMany).toHaveBeenCalledOnce();
      expect(tx.room.createMany).toHaveBeenCalledOnce();
      expect(tx.bed.createMany).toHaveBeenCalledOnce();
    },
  );

  it("bounds bed insert sizes for large layouts", async () => {
    const tx = transaction();
    const units = Array.from({ length: 22 }, (_, index) => ({
      ...unit,
      unitName: `Room ${index}`,
      bedCodes: Array.from({ length: 50 }, (_, bed) => `B${bed}`),
    }));
    await createPropertyLayout(
      tx as unknown as Prisma.TransactionClient,
      "property",
      "building",
      units,
      false,
    );
    expect(tx.room.createMany).toHaveBeenCalledOnce();
    expect(
      tx.bed.createMany.mock.calls.map(([args]) => args.data.length),
    ).toEqual([1000, 100]);
  });

  it("creates three floors, six flats and eighteen rooms in four insert batches", async () => {
    const tx = transaction();
    const units = Array.from({ length: 3 }, (_, floorNumber) =>
      Array.from({ length: 8 }, (_, index) => ({
        ...unit,
        floorNumber,
        floorName: `Floor ${floorNumber}`,
        unitName: `Unit ${index + 1}`,
        kind: index < 2 ? ("FLAT" as const) : ("ROOM" as const),
      })),
    ).flat();
    await createPropertyLayout(
      tx as unknown as Prisma.TransactionClient,
      "property",
      "building",
      units,
      false,
    );
    expect(tx.floor.createMany.mock.calls[0][0].data).toHaveLength(3);
    const rooms = tx.room.createMany.mock.calls[0][0].data;
    expect(
      rooms.filter((room: { kind: string }) => room.kind === "FLAT"),
    ).toHaveLength(6);
    expect(
      rooms.filter((room: { kind: string }) => room.kind === "ROOM"),
    ).toHaveLength(18);
    expect(tx.bed.createMany.mock.calls[0][0].data).toHaveLength(48);
    for (const model of Object.values(tx))
      expect(model.createMany).toHaveBeenCalledOnce();
  });

  it("propagates insert errors so the surrounding transaction rolls back", async () => {
    const tx = transaction();
    const error = new Error("room insert failed");
    tx.room.createMany.mockRejectedValue(error);
    await expect(
      createPropertyLayout(
        tx as unknown as Prisma.TransactionClient,
        "property",
        "building",
        [unit],
        false,
      ),
    ).rejects.toBe(error);
    expect(tx.bed.createMany).not.toHaveBeenCalled();
  });
});
