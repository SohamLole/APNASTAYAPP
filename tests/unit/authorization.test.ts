import { describe, expect, it } from "vitest";
import {
  authenticated,
  propertyAdmin,
  superAdmin,
  tenant,
  partnerMember,
  corporateMember,
  type Principal,
} from "@/server/authorization/policy";

const base: Principal = {
  id: "user-test",
  name: "Fictional test user",
  status: "ENABLED",
  emailVerified: true,
  internalRole: "NONE",
  assignment: null,
  tenantProfile: null,
  partnerMemberships: [],
  corporateMemberships: [],
};
describe("independent authorization contexts", () => {
  it.each([authenticated, propertyAdmin, superAdmin, tenant])(
    "rejects anonymous access through each guard",
    (guard) => {
      expect(() => guard(null)).toThrow();
    },
  );
  it("rejects suspended and unverified users", () => {
    expect(() => authenticated({ ...base, status: "SUSPENDED" })).toThrow();
    expect(() => authenticated({ ...base, emailVerified: false })).toThrow();
  });
  it("tenant cannot access either internal admin context", () => {
    const user = { ...base, tenantProfile: { id: "tenant-a" } };
    expect(tenant(user).tenantId).toBe("tenant-a");
    expect(() => propertyAdmin(user)).toThrow();
    expect(() => superAdmin(user)).toThrow();
  });
  it("property admin gets exactly the saved scope and no super admin access", () => {
    const user: Principal = {
      ...base,
      internalRole: "PROPERTY_ADMIN",
      assignment: {
        propertyId: "property-a",
        property: { name: "Fictional A", ownershipType: "APNASTAY" },
      },
    };
    expect(propertyAdmin(user).assignedPropertyId).toBe("property-a");
    expect(() => superAdmin(user)).toThrow();
    expect(() => propertyAdmin({ ...user, assignment: null })).toThrow();
  });
  it("a partner owner gains no internal or tenant permissions", () => {
    const user = {
      ...base,
      partnerMemberships: [{ organizationId: "partner-a" }],
    };
    expect(partnerMember(user, "partner-a").organizationId).toBe("partner-a");
    expect(() => partnerMember(user, "partner-b")).toThrow();
    expect(() => propertyAdmin(user)).toThrow();
    expect(() => superAdmin(user)).toThrow();
    expect(() => tenant(user)).toThrow();
  });
  it("super admin does not inherit private partner or corporate access", () => {
    const user: Principal = { ...base, internalRole: "SUPER_ADMIN" };
    expect(() => partnerMember(user, "partner-a")).toThrow();
    expect(() => corporateMember(user, "company-a")).toThrow();
  });
  it("corporate access is membership scoped and never confers tenant access", () => {
    const user = {
      ...base,
      corporateMemberships: [{ corporateAccountId: "company-a" }],
    };
    expect(corporateMember(user, "company-a").corporateAccountId).toBe(
      "company-a",
    );
    expect(() => corporateMember(user, "company-b")).toThrow();
    expect(() => tenant(user)).toThrow();
  });
});
