import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("@/database/client", () => ({
  getDb: () => ({ $transaction: state.transaction }),
}));
vi.mock("@/server/authorization/guards", () => ({
  requirePropertyAdmin: async () => ({
    assignedPropertyId: "assigned-property",
  }),
}));
import {
  getAdminDashboard,
  getAdminInventory,
} from "@/server/repositories/admin";

function reads() {
  return {
    bedAvailability: { findMany: vi.fn().mockResolvedValue([]) },
    booking: {
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
    },
    tenancy: { findMany: vi.fn().mockResolvedValue([]) },
    invitation: { count: vi.fn().mockResolvedValue(0) },
    building: { findMany: vi.fn().mockResolvedValue([]) },
    roomType: { findMany: vi.fn().mockResolvedValue([]) },
    propertyAmenity: { findMany: vi.fn().mockResolvedValue([]) },
  };
}
beforeEach(() => {
  state.transaction.mockReset();
});

it("loads an empty dashboard in a bounded consistent snapshot scoped to the assigned property", async () => {
  const tx = reads();
  state.transaction.mockImplementation(async (work) => work(tx));
  const result = await getAdminDashboard();
  expect(result).toMatchObject({
    arrivals: [],
    departures: [],
    invitations: 0,
    pending: 0,
  });
  expect(state.transaction.mock.calls[0][1]).toEqual({
    isolationLevel: "RepeatableRead",
    timeout: 15000,
  });
  for (const read of [
    tx.bedAvailability.findMany,
    tx.booking.findMany,
    tx.tenancy.findMany,
    tx.invitation.count,
    tx.booking.count,
  ]) {
    expect(read).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ propertyId: "assigned-property" }),
      }),
    );
  }
});

it("loads inventory with the same timeout headroom without changing its snapshot isolation", async () => {
  const tx = reads();
  state.transaction.mockImplementation(async (work) => work(tx));
  const result = await getAdminInventory();
  expect(result.buildings).toEqual([]);
  expect(state.transaction.mock.calls[0][1]).toEqual({
    isolationLevel: "RepeatableRead",
    timeout: 15000,
  });
  expect(tx.building.findMany).toHaveBeenCalledWith(
    expect.objectContaining({ where: { propertyId: "assigned-property" } }),
  );
});
