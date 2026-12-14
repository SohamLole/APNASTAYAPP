import "server-only";
import { getDb } from "@/database/client";
import { developmentLoginEnabled } from "@/server/auth/development";
import { requireTenant } from "@/server/authorization/guards";
import { requireCurrentTenantStay } from "@/server/services/tenants/scope";
import { consumeLimit } from "@/server/security/rate-limit";
import { AccessError } from "@/server/security/errors";
import { writeAudit } from "@/server/audit/service";

export async function runDevelopmentIdentityMock() {
  if (!developmentLoginEnabled()) throw new AccessError(404);
  const auth = await requireTenant();
  await consumeLimit("identity-development-mock", auth.userId, 20, 3600);
  return getDb().$transaction(async (tx) => {
    const stay = await requireCurrentTenantStay(tx, auth.tenantId);
    const fixture = await tx.user.findFirst({
      where: {
        id: auth.userId,
        isDevelopmentFixture: true,
        tenantProfile: { tenancies: { some: { id: stay.id } } },
      },
      select: {
        name: true,
        tenantProfile: {
          select: {
            tenancies: {
              where: { id: stay.id, property: { isDevelopmentFixture: true } },
              select: { id: true },
            },
          },
        },
      },
    });
    if (!fixture?.tenantProfile?.tenancies.length) throw new AccessError(404);
    const verification = await tx.identityVerification.create({
      data: {
        tenantId: auth.tenantId,
        method: "DEVELOPMENT_MOCK",
        provider: "APNASTAY_DEVELOPMENT_SIMULATOR",
        status: "VERIFIED",
        assurance: "DEVELOPMENT_MOCK",
        verifiedName: fixture.name,
        initiatedAt: new Date(),
        verifiedAt: new Date(),
      },
    });
    await writeAudit(tx, {
      action: "IDENTITY_VERIFICATION_STARTED",
      subjectType: "IdentityVerification",
      subjectId: verification.id,
      actorId: auth.userId,
      propertyId: stay.propertyId,
    });
    await writeAudit(tx, {
      action: "IDENTITY_VERIFICATION_SUCCEEDED",
      subjectType: "IdentityVerification",
      subjectId: verification.id,
      actorId: auth.userId,
      propertyId: stay.propertyId,
    });
    return { id: verification.id, status: "DEVELOPMENT_MOCK" as const };
  });
}
