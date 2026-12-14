import "server-only";
import { getDb } from "@/database/client";
import type { Prisma } from "@/generated/prisma/client";
import {
  updateEnquiryStatusSchema,
  updateVisitStatusSchema,
  type EnquiryStatus,
  type EnquiryWorkspace,
} from "@/domain/leads/enquiries";
import {
  requirePropertyAdmin,
  requireSuperAdmin,
} from "@/server/authorization/guards";
import { writeAudit } from "@/server/audit/service";
import { AccessError, OperationError } from "@/server/security/errors";
import { partnerActor } from "@/server/services/partners/scope";

async function enquiryAccess(workspace: EnquiryWorkspace): Promise<{
  actorId: string;
  property: Prisma.PropertyWhereInput;
}> {
  const production = process.env.NODE_ENV === "production";
  const visible = production ? { isDevelopmentFixture: false } : {};
  const activeUser = {
    status: "ENABLED",
    emailVerified: true,
    ...visible,
  } as const;

  if (workspace === "admin") {
    const actor = await requirePropertyAdmin();
    if (actor.ownershipType !== "APNASTAY") throw new AccessError(403);
    return {
      actorId: actor.userId,
      property: {
        ...visible,
        id: actor.assignedPropertyId,
        ownershipType: "APNASTAY",
        admins: {
          some: {
            userId: actor.userId,
            user: { ...activeUser, internalRole: "PROPERTY_ADMIN" },
          },
        },
      },
    };
  }
  if (workspace === "super-admin") {
    const actor = await requireSuperAdmin();
    return {
      actorId: actor.id,
      property: { ...visible, ownershipType: "APNASTAY" },
    };
  }

  const actor = await partnerActor("OWNER");
  if (actor.serviceMode !== "LISTING_ONLY") throw new AccessError(403);
  return {
    actorId: actor.id,
    property: {
      ...visible,
      ownershipType: "PARTNER",
      partnerOrganizationId: actor.organizationId,
      partnerOrganization: {
        status: { not: "SUSPENDED" },
        serviceMode: "LISTING_ONLY",
        memberships: {
          some: {
            userId: actor.id,
            role: "OWNER",
            user: {
              ...activeUser,
              internalRole: "NONE",
              tenantProfile: null,
              corporateMemberships: { none: {} },
            },
          },
        },
      },
    },
  };
}

const pageSize = 30;
export async function listEnquiries(
  workspace: EnquiryWorkspace,
  page: number,
  status?: EnquiryStatus,
  visitsOnly = false,
) {
  const { property } = await enquiryAccess(workspace);
  const db = getDb();
  const rows = await db.propertyEnquiry.findMany({
    where: {
      property,
      status,
      ...(visitsOnly ? { visitStatus: { not: null } } : {}),
    },
    select: {
      id: true,
      propertyId: true,
      name: true,
      email: true,
      message: true,
      source: true,
      status: true,
      campaignSource: true,
      campaignMedium: true,
      campaignName: true,
      availabilityEmailOptInAt: true,
      intendedMoveInDate: true,
      visitPreferredDate: true,
      visitPreferredWindow: true,
      visitStatus: true,
      visitScheduledFor: true,
      createdAt: true,
      property: { select: { name: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * pageSize,
    take: pageSize + 1,
  });
  const pageRows = rows.slice(0, pageSize);
  if (!pageRows.length) return { enquiries: [], hasMore: false };

  // A contact can send a new message or enquire about more than one property.
  // Preserve those messages and flag repeated email addresses within each PG.
  const repeated = await db.propertyEnquiry.groupBy({
    by: ["propertyId", "email"],
    where: {
      property,
      OR: pageRows.map(({ propertyId, email }) => ({ propertyId, email })),
    },
    having: { email: { _count: { gt: 1 } } },
  });
  const repeatKeys = new Set(
    repeated.map((row) => `${row.propertyId}:${row.email}`),
  );
  return {
    enquiries: pageRows.map((row) => ({
      ...row,
      isRepeat: repeatKeys.has(`${row.propertyId}:${row.email}`),
    })),
    hasMore: rows.length > pageSize,
  };
}

export async function updateVisitStatus(input: unknown) {
  const { workspace, id, expectedStatus, status, scheduledFor } =
    updateVisitStatusSchema.parse(input);
  const { actorId, property } = await enquiryAccess(workspace);
  const conflict = "This visit was updated. Refresh the inbox and try again.";
  return getDb().$transaction(async (tx) => {
    const visit = await tx.propertyEnquiry.findFirst({
      where: { id, property, visitStatus: { not: null } },
      select: { propertyId: true, visitStatus: true, visitScheduledFor: true },
    });
    if (!visit) throw new AccessError(404);

    const agreedTime =
      status === "CONFIRMED" && scheduledFor ? new Date(scheduledFor) : null;
    if (
      visit.visitStatus === status &&
      (status !== "CONFIRMED" ||
        (agreedTime &&
          agreedTime.getTime() === visit.visitScheduledFor?.getTime()))
    )
      return { ok: true };
    if (visit.visitStatus !== expectedStatus)
      throw new OperationError(conflict);
    if (
      (expectedStatus === "REQUESTED" && status === "CANCELLED") ||
      (expectedStatus === "CONFIRMED" && status !== "CANCELLED") ||
      (expectedStatus !== "REQUESTED" && expectedStatus !== "CONFIRMED")
    )
      throw new OperationError("This visit status cannot be changed.");
    if (
      status === "CONFIRMED" &&
      (!agreedTime ||
        !Number.isFinite(agreedTime.getTime()) ||
        agreedTime.getTime() <= Date.now())
    )
      throw new OperationError(
        "Enter the future date and time you agreed with the guest.",
      );

    const result = await tx.propertyEnquiry.updateMany({
      where: { id, property, visitStatus: expectedStatus },
      data: {
        visitStatus: status,
        ...(agreedTime ? { visitScheduledFor: agreedTime } : {}),
      },
    });
    if (result.count !== 1) throw new OperationError(conflict);
    await writeAudit(tx, {
      actorId,
      propertyId: visit.propertyId,
      subjectType: "PropertyEnquiry",
      subjectId: id,
      action: "PROPERTY_VISIT_STATUS_CHANGED",
      metadata: { visitStatus: status },
    });
    return { ok: true };
  });
}

export async function updateEnquiryStatus(input: unknown) {
  const { workspace, id, expectedStatus, status } =
    updateEnquiryStatusSchema.parse(input);
  const { actorId, property } = await enquiryAccess(workspace);
  const conflict = "This enquiry was updated. Refresh the inbox and try again.";
  return getDb().$transaction(async (tx) => {
    const enquiry = await tx.propertyEnquiry.findFirst({
      where: { id, property },
      select: { propertyId: true, status: true },
    });
    if (!enquiry) throw new AccessError(404);
    if (enquiry.status === status) return { ok: true };
    if (enquiry.status !== expectedStatus) throw new OperationError(conflict);

    const result = await tx.propertyEnquiry.updateMany({
      where: { id, property, status: expectedStatus },
      data: { status },
    });
    if (result.count !== 1) throw new OperationError(conflict);
    await writeAudit(tx, {
      actorId,
      propertyId: enquiry.propertyId,
      subjectType: "PropertyEnquiry",
      subjectId: id,
      action: "PROPERTY_ENQUIRY_STATUS_CHANGED",
      metadata: { enquiryStatus: status },
    });
    return { ok: true };
  });
}
