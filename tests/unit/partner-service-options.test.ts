import { beforeEach, expect, it, vi } from "vitest";

const { transaction, email } = vi.hoisted(() => ({
  transaction: vi.fn(),
  email: vi.fn(),
}));
vi.mock("@/database/client", () => ({
  getDb: () => ({ $transaction: transaction }),
}));
vi.mock("@/server/authorization/guards", () => ({
  requireAuthenticatedUser: async () => ({ id: "verified-owner" }),
}));
vi.mock("@/server/security/rate-limit", () => ({ consumeLimit: vi.fn() }));
vi.mock("@/server/audit/service", () => ({ writeAudit: vi.fn() }));
vi.mock("@/server/services/notifications/email", () => ({
  emailDelivery: () => ({ sendActivation: email }),
}));

import {
  createPartnerOrganization,
  registerPartner,
} from "@/server/services/partners/partner-operations";

beforeEach(() => {
  transaction.mockReset();
  email.mockReset();
});

it.each(["MANAGEMENT", "LISTING_ONLY"] as const)(
  "keeps the selected %s mode through verification and organization setup",
  async (serviceMode) => {
    const invitation = { id: "invitation-1", partnerServiceMode: serviceMode };
    transaction.mockImplementationOnce(async (work) =>
      work({
        $executeRaw: vi.fn(),
        user: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: "verified-owner" }),
        },
        invitation: {
          create: vi.fn().mockImplementation(({ data }) => {
            expect(data.partnerServiceMode).toBe(serviceMode);
            return invitation;
          }),
        },
      }),
    );
    await registerPartner({
      name: "Example Owner",
      email: "owner@example.com",
      serviceMode,
    });
    expect(email).toHaveBeenCalledOnce();

    const createOrganization = vi.fn().mockResolvedValue({ id: "org-1" });
    transaction.mockImplementationOnce(async (work) =>
      work({
        $executeRaw: vi.fn(),
        user: {
          findUnique: vi.fn().mockResolvedValue({
            internalRole: "NONE",
            tenantProfile: null,
            corporateMemberships: [],
            partnerMemberships: [],
            invitations: [invitation],
          }),
        },
        partnerOrganization: { create: createOrganization },
      }),
    );
    await createPartnerOrganization({
      brandName: "Example PG",
      legalName: "Example PG Business",
      businessEmail: "owner@example.com",
      billingEmail: "owner@example.com",
      phone: "+919876543210",
    });
    expect(createOrganization).toHaveBeenCalledWith({
      data: expect.objectContaining({ serviceMode }),
      select: { id: true },
    });
  },
);
