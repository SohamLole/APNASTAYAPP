import { AccessError } from "@/server/security/errors";

export type Principal = {
  id: string;
  name: string;
  internalRole: "NONE" | "SUPER_ADMIN" | "PROPERTY_ADMIN";
  status: "INVITED" | "ENABLED" | "SUSPENDED";
  emailVerified: boolean;
  assignment: {
    propertyId: string;
    property: {
      name: string;
      ownershipType: "APNASTAY" | "PARTNER";
      isDevelopmentFixture?: boolean;
    };
  } | null;
  tenantProfile: { id: string } | null;
  partnerMemberships: { organizationId: string }[];
  invitations?: { id: string }[];
  corporateMemberships: { corporateAccountId: string }[];
};
export type Portal =
  "tenant" | "admin" | "super-admin" | "partner" | "corporate";

export function authenticated(principal: Principal | null): Principal {
  if (!principal) throw new AccessError(401);
  if (principal.status !== "ENABLED" || !principal.emailVerified)
    throw new AccessError(403);
  return principal;
}
export function superAdmin(principal: Principal | null) {
  const user = authenticated(principal);
  if (user.internalRole !== "SUPER_ADMIN") throw new AccessError(403);
  return user;
}
export function propertyAdmin(principal: Principal | null) {
  const user = authenticated(principal);
  if (
    user.internalRole !== "PROPERTY_ADMIN" ||
    !user.assignment ||
    (process.env.NODE_ENV === "production" &&
      user.assignment.property.isDevelopmentFixture)
  )
    throw new AccessError(403);
  return {
    userId: user.id,
    assignedPropertyId: user.assignment.propertyId,
    propertyName: user.assignment.property.name,
    ownershipType: user.assignment.property.ownershipType,
  };
}
export function tenant(principal: Principal | null) {
  const user = authenticated(principal);
  if (!user.tenantProfile) throw new AccessError(403);
  return { userId: user.id, tenantId: user.tenantProfile.id };
}
export function partnerMember(
  principal: Principal | null,
  organizationId: string,
) {
  const user = authenticated(principal);
  if (
    !user.partnerMemberships.some(
      (membership) => membership.organizationId === organizationId,
    )
  )
    throw new AccessError(403);
  return { userId: user.id, organizationId };
}
export function corporateMember(
  principal: Principal | null,
  corporateAccountId: string,
) {
  const user = authenticated(principal);
  if (
    !user.corporateMemberships.some(
      (membership) => membership.corporateAccountId === corporateAccountId,
    )
  )
    throw new AccessError(403);
  return { userId: user.id, corporateAccountId };
}
export function portalHome(user: Principal): string {
  if (user.internalRole === "SUPER_ADMIN") return "/super-admin";
  if (user.internalRole === "PROPERTY_ADMIN" && user.assignment)
    return "/admin";
  if (user.tenantProfile) return "/tenant";
  if (user.partnerMemberships.length || user.invitations?.length)
    return "/partner";
  if (user.corporateMemberships.length) return "/corporate";
  return "/access-denied";
}
