import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { adminTransaction } from "../administration/property-transaction";
import {
  operationsSchema,
  type OperationsInput,
} from "@/domain/operations/schemas";
import { canTransition, terminal } from "@/domain/operations/domain";
import { AccessError, OperationError } from "@/server/security/errors";
import { consumeLimit } from "@/server/security/rate-limit";
import { writeAudit } from "@/server/audit/service";
export type Tx = Prisma.TransactionClient;
const conflict = () =>
  new OperationError(
    "This record was updated by another Admin action. Refresh and review the latest status.",
  );
export function assertVersion(current: number, expected: number | undefined) {
  if (current !== expected) throw conflict();
}
export async function validateLocation(
  tx: Tx,
  propertyId: string,
  input: {
    buildingId?: string | null;
    floorId?: string | null;
    roomId?: string | null;
    bedId?: string | null;
  },
) {
  let { buildingId, floorId, roomId } = input;
  const { bedId } = input;
  if (bedId) {
    const b = await tx.bed.findFirst({
      where: { id: bedId, room: { floor: { building: { propertyId } } } },
    });
    if (!b) throw new AccessError(404);
    if (roomId && roomId !== b.roomId)
      throw new OperationError(
        "The selected bed does not belong to this room.",
      );
    roomId = b.roomId;
  }
  if (roomId) {
    const r = await tx.room.findFirst({
      where: { id: roomId, floor: { building: { propertyId } } },
    });
    if (!r) throw new AccessError(404);
    if (floorId && floorId !== r.floorId)
      throw new OperationError(
        "The selected room does not belong to this floor.",
      );
    floorId = r.floorId;
  }
  if (floorId) {
    const f = await tx.floor.findFirst({
      where: { id: floorId, building: { propertyId } },
    });
    if (!f) throw new AccessError(404);
    if (buildingId && buildingId !== f.buildingId)
      throw new OperationError(
        "The selected floor does not belong to this building.",
      );
    buildingId = f.buildingId;
  }
  if (
    buildingId &&
    !(await tx.building.findFirst({ where: { id: buildingId, propertyId } }))
  )
    throw new AccessError(404);
  return {
    buildingId: buildingId ?? null,
    floorId: floorId ?? null,
    roomId: roomId ?? null,
    bedId: bedId ?? null,
  };
}
export async function executeOperations(
  tx: Tx,
  propertyId: string,
  actorId: string,
  d: OperationsInput,
): Promise<{ id: string }> {
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(d))
    .digest("hex");
  const prior = await tx.operationCommand.findUnique({
    where: { propertyId_key: { propertyId, key: d.key } },
  });
  if (prior) {
    if (prior.fingerprint !== fingerprint || prior.actorId !== actorId)
      throw new OperationError(
        "This retry key was used for a different action.",
      );
    return prior.result as { id: string };
  }
  const audit = (
    action: Parameters<typeof writeAudit>[1]["action"],
    subjectType: Parameters<typeof writeAudit>[1]["subjectType"],
    subjectId: string,
  ) => writeAudit(tx, { action, subjectType, subjectId, actorId, propertyId });
  let result: { id: string };
  if (d.action === "request.create") {
    if (
      d.tenancyId &&
      !(await tx.tenancy.findFirst({ where: { id: d.tenancyId, propertyId } }))
    )
      throw new AccessError(404);
    if (
      d.reportedStaffId &&
      !(await tx.staffPayee.findFirst({
        where: { id: d.reportedStaffId, propertyId },
      }))
    )
      throw new AccessError(404);
    const location = await validateLocation(tx, propertyId, d);
    const row = await tx.operationalRequest.create({
      data: {
        propertyId,
        createdBy: actorId,
        kind: d.kind,
        title: d.title,
        description: d.description,
        category: d.category,
        priority: d.priority,
        tenancyId: d.tenancyId,
        reportedStaffId: d.reportedStaffId,
        origin: "ADMIN",
        status: d.kind === "REQUEST" ? "SUBMITTED" : "OPEN",
        ...(d.kind === "MAINTENANCE"
          ? { maintenance: { create: location } }
          : {}),
        ...(d.kind === "COMPLAINT"
          ? { complaint: { create: { confidentiality: "ADMIN_ONLY" } } }
          : {}),
        events: {
          create: {
            actorId,
            type: "CREATED",
            body: "Request recorded.",
            visibility: "TENANT_VISIBLE",
          },
        },
      },
    });
    await audit("OPERATION_CREATED", "OperationalRequest", row.id);
    result = { id: row.id };
  } else if (d.action === "staff.save") {
    const current = d.id
      ? await tx.staffPayee.findFirst({ where: { id: d.id, propertyId } })
      : null;
    if (d.id && !current) throw new AccessError(404);
    if (current) assertVersion(current.version, d.version);
    if (d.leftOn && (!d.joinedOn || d.leftOn < d.joinedOn))
      throw new OperationError(
        "Leaving date must be on or after joining date.",
      );
    if (d.employmentStatus === "LEFT" && !d.leftOn)
      throw new OperationError("Enter the leaving date.");
    if (d.employmentStatus !== "LEFT" && d.leftOn)
      throw new OperationError("A leaving date requires Left status.");
    const fields = {
      name: d.name,
      role: d.role,
      roleLabel: d.role.toLowerCase().replaceAll("_", " "),
      employmentStatus: d.employmentStatus,
      active: d.employmentStatus === "ACTIVE",
      phone: d.phone ?? null,
      email: d.email ?? null,
      joinedOn: d.joinedOn ? new Date(d.joinedOn) : null,
      leftOn: d.leftOn ? new Date(d.leftOn) : null,
      notes: d.notes ?? null,
    };
    const row = current
      ? await tx.staffPayee.update({
          where: { id: current.id },
          data: { ...fields, version: { increment: 1 } },
        })
      : await tx.staffPayee.create({ data: { ...fields, propertyId } });
    await audit(
      !current
        ? "STAFF_PAYEE_CREATED"
        : row.active
          ? "STAFF_UPDATED"
          : "STAFF_DEACTIVATED",
      "StaffPayee",
      row.id,
    );
    result = { id: row.id };
  } else if (d.action === "notice.save") {
    const current = d.id
      ? await tx.notice.findFirst({ where: { id: d.id, propertyId } })
      : null;
    if (d.id && !current) throw new AccessError(404);
    if (current) {
      assertVersion(current.version, d.version);
      if (current.status !== "DRAFT")
        throw new OperationError(
          "Published notices are retained unchanged. Archive and publish a new notice.",
        );
    }
    const loc = await validateLocation(tx, propertyId, d);
    const target =
      d.audience === "BUILDING"
        ? d.buildingId
        : d.audience === "FLOOR"
          ? d.floorId
          : d.audience === "ROOM"
            ? d.roomId
            : null;
    if (d.audience !== "ALL_ACTIVE_TENANTS" && !target)
      throw new OperationError("Choose the audience location.");
    if (d.expiresAt && new Date(d.expiresAt) <= new Date())
      throw new OperationError("Expiry must be in the future.");
    const fields = {
      title: d.title,
      body: d.body,
      priority: d.priority,
      audience: d.audience,
      buildingId: d.audience === "BUILDING" ? loc.buildingId : null,
      floorId: d.audience === "FLOOR" ? loc.floorId : null,
      roomId: d.audience === "ROOM" ? loc.roomId : null,
      acknowledgementRequired: d.acknowledgementRequired,
      expiresAt: d.expiresAt ? new Date(d.expiresAt) : null,
    };
    const row = current
      ? await tx.notice.update({
          where: { id: current.id },
          data: { ...fields, version: { increment: 1 } },
        })
      : await tx.notice.create({
          data: { ...fields, propertyId, createdBy: actorId },
        });
    await audit(current ? "NOTICE_EDITED" : "NOTICE_CREATED", "Notice", row.id);
    result = { id: row.id };
  } else if (d.action === "notice.publish" || d.action === "notice.archive") {
    const row = await tx.notice.findFirst({ where: { id: d.id, propertyId } });
    if (!row) throw new AccessError(404);
    assertVersion(row.version, d.version);
    if (d.action === "notice.publish") {
      if (row.status !== "DRAFT")
        throw new OperationError("Only a draft can be published.");
      if (row.expiresAt && row.expiresAt <= new Date())
        throw new OperationError("Update the expired date before publication.");
      // SQL insert-select is bounded in application memory and snapshots actual active stays.
      await tx.$executeRaw`INSERT INTO "NoticeRecipient" ("noticeId","tenantId","eligibleAt")
        SELECT DISTINCT ${row.id}, t."tenantId", CURRENT_TIMESTAMP FROM "Tenancy" t
        WHERE t."propertyId"=${propertyId} AND t."startedAt" IS NOT NULL AND t."endedAt" IS NULL
        AND t.lifecycle IN ('ACTIVE','NOTICE_GIVEN','CHECKOUT_PENDING')
        AND (${row.audience}='ALL_ACTIVE_TENANTS' OR EXISTS (
          SELECT 1 FROM "BedAssignment" a JOIN "Bed" b ON b.id=a."bedId"
          JOIN "Room" r ON r.id=b."roomId" JOIN "Floor" f ON f.id=r."floorId"
          WHERE a."tenancyId"=t.id AND a."endsOn" IS NULL AND
          ((${row.audience}='BUILDING' AND f."buildingId"=${row.buildingId}) OR
           (${row.audience}='FLOOR' AND f.id=${row.floorId}) OR
           (${row.audience}='ROOM' AND r.id=${row.roomId}))))`;
      await tx.notice.update({
        where: { id: row.id },
        data: {
          status: "PUBLISHED",
          publishedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await audit("NOTICE_PUBLISHED", "Notice", row.id);
    } else {
      if (row.status === "ARCHIVED")
        throw new OperationError("This notice is already archived.");
      await tx.notice.update({
        where: { id: row.id },
        data: { status: "ARCHIVED", version: { increment: 1 } },
      });
      await audit("NOTICE_ARCHIVED", "Notice", row.id);
    }
    result = { id: row.id };
  } else {
    const row = await tx.operationalRequest.findFirst({
      where: { id: d.id, propertyId },
      include: { maintenance: true },
    });
    if (!row) throw new AccessError(404);
    assertVersion(row.version, d.version);
    let type = "",
      body = "",
      visibility: "INTERNAL_ONLY" | "TENANT_VISIBLE" = "INTERNAL_ONLY";
    let action: Parameters<typeof writeAudit>[1]["action"] =
      "OPERATION_STATUS_CHANGED";
    const update: Prisma.OperationalRequestUpdateInput = {
      version: { increment: 1 },
    };
    if (d.action === "request.transition") {
      if (!canTransition(row.kind, row.status, d.status))
        throw new OperationError(
          "This transition is unavailable. Refresh to review the current workflow.",
        );
      if (
        ["RESOLVED", "COMPLETED", "REJECTED", "CANCELLED"].includes(d.status) &&
        !d.reason
      )
        throw new OperationError("Add a resolution or reason for this action.");
      if (d.status === "SCHEDULED" && !row.maintenance?.scheduledAt)
        throw new OperationError("Set a maintenance schedule first.");
      update.status = d.status;
      if (["RESOLVED", "COMPLETED", "REJECTED", "CANCELLED"].includes(d.status))
        update.resolution = d.reason;
      if (["RESOLVED", "COMPLETED"].includes(d.status))
        update.completedAt = new Date();
      if (terminal.includes(d.status)) update.closedAt = new Date();
      type = "STATUS";
      body = `${row.status} → ${d.status}${d.reason ? ": " + d.reason : ""}`;
      visibility = "TENANT_VISIBLE";
      action = ["RESOLVED", "COMPLETED"].includes(d.status)
        ? "OPERATION_RESOLVED"
        : d.status === "CLOSED"
          ? "OPERATION_CLOSED"
          : "OPERATION_STATUS_CHANGED";
    } else if (d.action === "request.comment") {
      type = "COMMENT";
      body = d.body;
      visibility = d.visibility;
      action = "OPERATION_COMMENTED";
    } else if (d.action === "request.bed") {
      if (!row.maintenance?.bedId)
        throw new OperationError("This maintenance record has no bed.");
      const bed = await tx.bed.findUniqueOrThrow({
        where: { id: row.maintenance.bedId },
      });
      if (d.blocked) {
        if (terminal.includes(row.status) || row.status === "RESOLVED")
          throw new OperationError("Completed maintenance cannot block a bed.");
        const state = await tx.bedAvailability.findUniqueOrThrow({
          where: { bedId: bed.id },
        });
        if (state.state !== "VACANT" || bed.status !== "VACANT")
          throw new OperationError(
            "Only a vacant, available bed can be blocked. Resolve its stay or reservation first.",
          );
        if (
          await tx.maintenanceDetail.count({
            where: { bedId: bed.id, bedBlocked: true },
          })
        )
          throw new OperationError(
            "Another maintenance record already blocks this bed.",
          );
      } else if (!row.maintenance.bedBlocked || bed.status !== "MAINTENANCE")
        throw new OperationError(
          "The bed block changed. Review inventory before restoring it.",
        );
      await tx.bed.update({
        where: { id: bed.id },
        data: { status: d.blocked ? "MAINTENANCE" : "VACANT" },
      });
      await tx.maintenanceDetail.update({
        where: { requestId: row.id },
        data: { bedBlocked: d.blocked },
      });
      type = "BED_AVAILABILITY";
      body = (d.blocked ? "Bed blocked: " : "Bed restored: ") + d.reason;
      action = "OPERATION_BED_CHANGED";
      await audit("BED_AVAILABILITY_CHANGED", "Bed", bed.id);
    } else {
      if (terminal.includes(row.status) || row.status === "RESOLVED")
        throw new OperationError(
          "This record is complete. Historical assignments and schedules are retained.",
        );
      if (d.action === "request.assign") {
        const staff = d.staffId
          ? await tx.staffPayee.findFirst({
              where: { id: d.staffId, propertyId },
            })
          : null;
        if (d.staffId && !staff) throw new AccessError(404);
        if (staff && (!staff.active || staff.employmentStatus !== "ACTIVE"))
          throw new OperationError(
            "Only active staff can receive new assignments.",
          );
        update.assignedStaff = staff
          ? { connect: { id: staff.id } }
          : { disconnect: true };
        type = "ASSIGNMENT";
        body = staff ? "Assigned to " + staff.name : "Assignment cleared.";
        action = "OPERATION_ASSIGNED";
      } else if (d.action === "request.priority") {
        update.priority = d.priority;
        type = "PRIORITY";
        body = `${row.priority} → ${d.priority}`;
        action = "OPERATION_PRIORITY_CHANGED";
      } else if (d.action === "request.schedule") {
        if (!row.maintenance)
          throw new OperationError("Only maintenance can be scheduled.");
        await tx.maintenanceDetail.update({
          where: { requestId: row.id },
          data: { scheduledAt: new Date(d.scheduledAt) },
        });
        type = "SCHEDULE";
        body = "Scheduled for " + new Date(d.scheduledAt).toISOString();
        action = "OPERATION_SCHEDULED";
      }
    }
    await tx.operationalRequest.update({ where: { id: row.id }, data: update });
    await tx.operationEvent.create({
      data: { requestId: row.id, actorId, type, body, visibility },
    });
    await audit(action, "OperationalRequest", row.id);
    result = { id: row.id };
  }
  await tx.operationCommand.create({
    data: { propertyId, actorId, key: d.key, fingerprint, result },
  });
  return result;
}
export async function runOperations(input: unknown) {
  // The guarded seed calls only executeOperations outside a Next.js request.
  // Load request-bound authentication at the HTTP service boundary.
  const { requirePropertyAdmin } =
    await import("@/server/authorization/guards");
  const scope = await requirePropertyAdmin(),
    data = operationsSchema.parse(input);
  await consumeLimit("property-workflow", scope.userId, 360, 3600);
  return adminTransaction(scope, (tx, propertyId) =>
    executeOperations(tx, propertyId, scope.userId, data),
  );
}
