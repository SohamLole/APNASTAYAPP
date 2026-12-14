import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  userId: "user-a",
  status: "ENABLED",
  read: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/auth/auth", () => ({
  getAuth: () => ({
    api: { getSession: async () => ({ user: { id: state.userId } }) },
  }),
}));
vi.mock("@/database/client", () => ({
  getDb: () => ({ user: { findUnique: state.read } }),
}));
import {
  getPrincipal,
  requireAuthenticatedUser,
} from "@/server/authorization/guards";

beforeEach(() => {
  state.userId = "user-a";
  state.status = "ENABLED";
  state.read.mockReset().mockImplementation(async () => ({
    id: state.userId,
    name: "Fictional User",
    status: state.status,
    emailVerified: true,
    internalRole: "NONE",
    assignment: null,
    tenantProfile: null,
    partnerMemberships: [],
    corporateMemberships: [],
    invitations: [],
  }));
});

it("does not retain a principal across independent calls outside a render", async () => {
  expect((await getPrincipal())?.id).toBe("user-a");
  state.userId = "user-b";
  expect((await getPrincipal())?.id).toBe("user-b");
  expect(state.read).toHaveBeenCalledTimes(2);
});

it("rechecks suspension for subsequent calls outside a render", async () => {
  expect((await requireAuthenticatedUser()).id).toBe("user-a");
  state.status = "SUSPENDED";
  await expect(requireAuthenticatedUser()).rejects.toThrow();
  expect(state.read).toHaveBeenCalledTimes(2);
});
