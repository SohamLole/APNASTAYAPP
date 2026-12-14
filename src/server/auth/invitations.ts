import "server-only";
import { z } from "zod";
import { getDb } from "@/database/client";
import {
  requireAuthenticatedUser,
  requirePropertyAdmin,
  requireSuperAdmin,
} from "@/server/authorization/guards";
import {
  adminInvitationSchema,
  tenantInvitationSchema,
  activationSchema,
} from "@/domain/auth/schemas";
import { createToken, hashToken } from "@/server/security/tokens";
import { hashPassword } from "@/server/auth/password";
import {
  AccessError,
  InputError,
  OperationError,
} from "@/server/security/errors";
import { adminTransaction } from "../services/administration/property-transaction";
import { consumeLimit } from "@/server/security/rate-limit";
import { writeAudit } from "@/server/audit/service";
import { emailDelivery } from "../services/notifications/email";
import { completeTenantAdmission } from "../services/admissions/tenant-admission";

const expiry = () => new Date(Date.now() + 24 * 60 * 60 * 1000);
async function deliver(id: string, email: string, token: string) {
  try {
    await emailDelivery().sendActivation(email, token);
  } catch {
    await getDb().invitation.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
    throw new OperationError(
      "Invitation delivery failed. An authorized operator can reissue it.",
    );
  }
}

export async function invitePropertyAdmin(input: unknown) {
  const actor = await requireSuperAdmin();
  const data = adminInvitationSchema.parse(input);
  await consumeLimit("invite-admin", actor.id, 10, 3600);
  const token = createToken();
  const invitation = await getDb().$transaction(async (tx) => {
    const current = await tx.user.findFirst({
      where: {
        id: actor.id,
        status: "ENABLED",
        emailVerified: true,
        internalRole: "SUPER_ADMIN",
      },
    });
    if (!current) throw new AccessError(403);
    if (
      !(await tx.property.findFirst({
        where: {
          id: data.propertyId,
          ownershipType: "APNASTAY",
          ...(process.env.NODE_ENV === "production"
            ? { isDevelopmentFixture: false }
            : {}),
        },
        select: { id: true },
      }))
    )
      throw new AccessError(403);
    const user = await tx.user.create({
      data: {
        name: data.name,
        email: data.email,
        internalRole: "PROPERTY_ADMIN",
        assignment: { create: { propertyId: data.propertyId } },
      },
    });
    const invitation = await tx.invitation.create({
      data: {
        kind: "PROPERTY_ADMIN",
        userId: user.id,
        issuerId: actor.id,
        propertyId: data.propertyId,
        email: data.email,
        tokenHash: hashToken(token),
        expiresAt: expiry(),
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId: data.propertyId,
      action: "PROPERTY_ADMIN_INVITED",
      subjectType: "Invitation",
      subjectId: invitation.id,
    });
    return invitation;
  });
  await deliver(invitation.id, data.email, token);
  return { invitationId: invitation.id };
}

export async function inviteTenant(input: unknown) {
  const scope = await requirePropertyAdmin();
  const data = tenantInvitationSchema.parse(input); // Deliberately no propertyId or role input.
  await consumeLimit("invite-tenant", scope.userId, 30, 3600);
  const token = createToken();
  const invitation = await adminTransaction(scope, async (tx, propertyId) => {
    const assignment = { propertyId };
    const property = await tx.property.findUnique({
      where: { id: propertyId },
      select: {
        ownershipType: true,
        subscriptionTenantLimit: true,
        _count: {
          select: {
            tenancies: {
              where: {
                lifecycle: {
                  notIn: ["CHECKED_OUT", "SUSPENDED"],
                },
              },
            },
          },
        },
      },
    });
    if (
      property?.ownershipType === "PARTNER" &&
      property._count.tenancies >= property.subscriptionTenantLimit
    )
      throw new OperationError(
        `This PG has reached its ${property.subscriptionTenantLimit}-tenant subscription capacity. Ask the owner to increase the property capacity before inviting another resident.`,
      );
    const existing = await tx.user.findUnique({
      where: { email: data.email },
      select: {
        tenantProfile: {
          select: {
            tenancies: { where: { propertyId }, select: { id: true }, take: 1 },
          },
        },
      },
    });
    if (existing) {
      if (existing.tenantProfile?.tenancies.length)
        throw new OperationError(
          "This resident already has a stay at your property. Find them in Tenants and use their existing stay or resend their invitation.",
        );
      throw new OperationError(
        "An invitation cannot be created for this email. Ask the resident to contact APNASTAY support to link an existing account.",
      );
    }
    const user = await tx.user.create({
      data: {
        name: data.name,
        email: data.email,
        tenantProfile: {
          create: {
            phone: data.phone,
            tenancies: {
              create: {
                propertyId: assignment.propertyId,
                expectedCheckIn: data.expectedCheckIn
                  ? new Date(`${data.expectedCheckIn}T00:00:00Z`)
                  : undefined,
                payerType: data.payerType,
                expectedCheckoutDate: data.expectedCheckoutDate
                  ? new Date(`${data.expectedCheckoutDate}T00:00:00Z`)
                  : undefined,
              },
            },
          },
        },
      },
    });
    const invitation = await tx.invitation.create({
      data: {
        kind: "TENANT",
        userId: user.id,
        issuerId: scope.userId,
        propertyId: assignment.propertyId,
        email: data.email,
        tokenHash: hashToken(token),
        expiresAt: expiry(),
      },
    });
    await writeAudit(tx, {
      actorId: scope.userId,
      propertyId: assignment.propertyId,
      action: "TENANT_INVITED",
      subjectType: "Invitation",
      subjectId: invitation.id,
    });
    return invitation;
  });
  await deliver(invitation.id, data.email, token);
  return { invitationId: invitation.id };
}

export async function activateInvitation(input: unknown) {
  const data = activationSchema.parse(input);
  const tokenHash = hashToken(data.token);
  const candidate = await getDb().invitation.findFirst({
    where: {
      tokenHash,
      consumedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { id: true },
  });
  if (!candidate) throw new InputError();
  const password = await hashPassword(data.password);
  await getDb().$transaction(async (tx) => {
    const invitation = await tx.invitation.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (
      !invitation ||
      invitation.email !== invitation.user.email ||
      invitation.user.status !== "INVITED"
    )
      throw new InputError();
    const claimed = await tx.invitation.updateMany({
      where: {
        id: invitation.id,
        consumedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { consumedAt: new Date() },
    });
    if (claimed.count !== 1) throw new InputError();
    if (invitation.kind === "TENANT") {
      await completeTenantAdmission(tx, invitation, data.admission);
    }
    await tx.account.create({
      data: {
        userId: invitation.userId,
        providerId: "credential",
        accountId: invitation.userId,
        password,
      },
    });
    await tx.user.update({
      where: { id: invitation.userId },
      data: { status: "ENABLED", emailVerified: true },
    });
    await tx.invitation.updateMany({
      where: { userId: invitation.userId, consumedAt: null },
      data: { revokedAt: new Date() },
    });
    if (invitation.kind === "TENANT") {
      await tx.tenancy.updateMany({
        where: {
          tenant: { userId: invitation.userId },
          propertyId: invitation.propertyId!,
          lifecycle: "INVITED",
        },
        data: { lifecycle: "PHONE_VERIFICATION_PENDING" },
      });
    }
    await writeAudit(tx, {
      actorId: invitation.userId,
      propertyId: invitation.propertyId ?? undefined,
      action: "ACCOUNT_ACTIVATED",
      subjectType: "User",
      subjectId: invitation.userId,
      metadata: { kind: invitation.kind },
    });
  });
}

export async function reissueInvitation(invitationId: string) {
  const actor = await requireAuthenticatedUser();
  if (
    actor.internalRole !== "PROPERTY_ADMIN" &&
    actor.internalRole !== "SUPER_ADMIN"
  )
    throw new AccessError(403);
  const id = z.uuid().parse(invitationId);
  const invitation = await getDb().invitation.findFirst({
    where: {
      id,
      ...(actor.internalRole === "PROPERTY_ADMIN"
        ? {
            kind: "TENANT",
            propertyId: (await requirePropertyAdmin()).assignedPropertyId,
          }
        : { kind: "PROPERTY_ADMIN" }),
    },
  });
  if (!invitation) throw new AccessError(404);
  let actorId: string;
  if (invitation.kind === "TENANT") {
    const scope = await requirePropertyAdmin();
    if (invitation.propertyId !== scope.assignedPropertyId)
      throw new AccessError(404);
    actorId = scope.userId;
  } else if (invitation.kind === "PROPERTY_ADMIN") {
    actorId = (await requireSuperAdmin()).id;
  } else {
    throw new AccessError(403);
  }
  await consumeLimit("reissue", actorId, 10, 3600);
  const token = createToken();
  const reissueWork = async (
    tx: import("@/generated/prisma/client").Prisma.TransactionClient,
  ) => {
    const updated = await tx.invitation.updateMany({
      where: {
        id,
        propertyId: invitation.propertyId,
        consumedAt: null,
        user: { status: "INVITED", email: invitation.email },
      },
      data: {
        tokenHash: hashToken(token),
        expiresAt: expiry(),
        revokedAt: null,
      },
    });
    if (updated.count !== 1) throw new InputError();
    await writeAudit(tx, {
      actorId,
      propertyId: invitation.propertyId ?? undefined,
      action: "INVITATION_REISSUED",
      subjectType: "Invitation",
      subjectId: id,
    });
  };
  if (invitation.kind === "TENANT")
    await adminTransaction(
      await requirePropertyAdmin(),
      async (tx, propertyId) => {
        if (propertyId !== invitation.propertyId) throw new AccessError(404);
        return reissueWork(tx);
      },
    );
  else await getDb().$transaction(reissueWork);
  await deliver(id, invitation.email, token);
}
