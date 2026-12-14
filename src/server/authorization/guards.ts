import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/server/auth/auth";
import { getDb } from "@/database/client";
import { AccessError } from "@/server/security/errors";
import * as policy from "./policy";

// React cache shares work only within one Server Component render. API requests
// and subsequent navigations still read current sessions and grants.
export const getPrincipal = cache(
  async (): Promise<policy.Principal | null> => {
    const session = await getAuth().api.getSession({
      headers: await headers(),
    });
    if (!session) return null;
    // Read current grants from PostgreSQL rather than trusting cookie role claims.
    return getDb().user.findUnique({
      where: {
        id: session.user.id,
        ...(process.env.NODE_ENV === "production"
          ? { isDevelopmentFixture: false }
          : {}),
      },
      select: {
        id: true,
        name: true,
        internalRole: true,
        status: true,
        emailVerified: true,
        assignment: {
          select: {
            propertyId: true,
            property: {
              select: {
                name: true,
                ownershipType: true,
                isDevelopmentFixture: true,
              },
            },
          },
        },
        tenantProfile: { select: { id: true } },
        partnerMemberships: {
          where: { organization: { status: { not: "SUSPENDED" } } },
          select: { organizationId: true },
        },
        invitations: {
          where: { kind: "PARTNER_REGISTRATION", consumedAt: { not: null } },
          select: { id: true },
          take: 1,
        },
        corporateMemberships: {
          where: { corporateAccount: { status: { not: "SUSPENDED" } } },
          select: { corporateAccountId: true },
        },
      },
    });
  },
);

export async function requireAuthenticatedUser() {
  return policy.authenticated(await getPrincipal());
}
export async function requireSuperAdmin() {
  return policy.superAdmin(await getPrincipal());
}
export const requirePropertyAdmin = cache(async () => {
  const principal = await getPrincipal();
  const scope = policy.propertyAdmin(principal);
  if (principal?.assignment?.property.ownershipType === "PARTNER") {
    const property = await getDb().property.findFirst({
      where: {
        id: scope.assignedPropertyId,
        ownershipType: "PARTNER",
        status: "ACTIVE",
        partnerOrganization: {
          status: { not: "SUSPENDED" },
          serviceMode: "MANAGEMENT",
        },
      },
      select: {
        partnerOrganization: {
          select: {
            subscription: {
              select: {
                status: true,
                startedAt: true,
                currentPeriodEnd: true,
              },
            },
          },
        },
      },
    });
    const subscription = property?.partnerOrganization?.subscription;
    const now = new Date();
    if (
      !subscription ||
      subscription.status !== "ACTIVE" ||
      !subscription.startedAt ||
      subscription.startedAt > now ||
      !subscription.currentPeriodEnd ||
      subscription.currentPeriodEnd <= now
    )
      throw new AccessError(403);
  }
  return scope;
});
export async function requireTenant() {
  return policy.tenant(await getPrincipal());
}
export async function requirePartnerMembership(id: string) {
  return policy.partnerMember(await getPrincipal(), id);
}
export async function requireCorporateMembership(id: string) {
  return policy.corporateMember(await getPrincipal(), id);
}

export async function requirePortal(portal: policy.Portal) {
  try {
    const user = await requireAuthenticatedUser();
    if (portal === "admin") await requirePropertyAdmin();
    if (portal === "super-admin") policy.superAdmin(user);
    if (portal === "tenant") policy.tenant(user);
    if (
      portal === "partner" &&
      !user.partnerMemberships.length &&
      !user.invitations?.length
    )
      throw new AccessError(403);
    if (portal === "corporate" && !user.corporateMemberships.length)
      throw new AccessError(403);
    return user;
  } catch (error) {
    if (error instanceof AccessError)
      redirect(error.status === 401 ? "/login" : "/access-denied");
    throw error;
  }
}
