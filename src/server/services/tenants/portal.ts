import "server-only";
import { getDb } from "@/database/client";
import { requireTenant } from "@/server/authorization/guards";
import { tenantActionSchema } from "@/domain/tenants/portal";
import { consumeLimit } from "@/server/security/rate-limit";
import { AccessError, OperationError } from "@/server/security/errors";
import { requireCurrentTenantStay } from "@/server/services/tenants/scope";
import { writeAudit } from "@/server/audit/service";
import { businessToday, dateValue } from "@/domain/admin/domain";
import { inactive } from "@/domain/operations/domain";

export async function runTenantAction(input: unknown) {
  const auth = await requireTenant();
  const data = tenantActionSchema.parse(input);
  await consumeLimit("tenant-portal", auth.userId, 180, 3600);
  return getDb().$transaction(
    async (tx) => {
      const stay = await requireCurrentTenantStay(tx, auth.tenantId);
      const audit = (
        action:
          | "TENANT_PROFILE_UPDATED"
          | "OPERATION_CREATED"
          | "OPERATION_COMMENTED"
          | "LEAVING_NOTICE_SUBMITTED"
          | "LEAVING_NOTICE_CANCELLED",
        subjectType: "User" | "OperationalRequest" | "LeavingNotice",
        subjectId: string,
      ) =>
        writeAudit(tx, {
          action,
          subjectType,
          subjectId,
          actorId: auth.userId,
          propertyId: stay.propertyId,
        });

      if (data.action === "profile.update") {
        const birth = data.dateOfBirth ? dateValue(data.dateOfBirth) : null;
        const joining = data.joiningDate ? dateValue(data.joiningDate) : null;
        if (
          birth &&
          (data.dateOfBirth! < "1900-01-01" ||
            data.dateOfBirth! > businessToday())
        )
          throw new OperationError("Enter a valid date of birth.");
        if (joining && data.joiningDate! > businessToday())
          throw new OperationError("Joining date cannot be in the future.");
        const current = await tx.tenantProfile.findUniqueOrThrow({
          where: { id: auth.tenantId },
          select: { phone: true },
        });
        await tx.user.update({
          where: { id: auth.userId },
          data: { name: data.name },
        });
        await tx.tenantProfile.update({
          where: { id: auth.tenantId },
          data: {
            phone: data.phone,
            ...(current.phone !== data.phone ? { phoneVerifiedAt: null } : {}),
            dateOfBirth: birth,
            gender: data.gender,
            permanentAddress: data.permanentAddress,
            previousAddress: data.previousAddress,
            companyName: data.companyName,
            employeeId: data.employeeId,
            designation: data.designation,
            officeAddress: data.officeAddress,
            officeContact: data.officeContact,
            joiningDate: joining,
            emergencyName: data.emergencyName,
            emergencyRelationship: data.emergencyRelationship,
            emergencyPhone: data.emergencyPhone,
            emergencyAddress: data.emergencyAddress,
          },
        });
        await audit("TENANT_PROFILE_UPDATED", "User", auth.userId);
        return { id: auth.tenantId };
      }

      if (data.action === "operation.create") {
        if (!stay.lifecycle.match(/^(ACTIVE|NOTICE_GIVEN|CHECKOUT_PENDING)$/))
          throw new OperationError(
            "Requests become available when your stay is active.",
          );
        const assignment = await tx.bedAssignment.findFirst({
          where: { tenancyId: stay.id, endsOn: null },
          orderBy: { startsOn: "desc" },
          select: {
            bedId: true,
            bed: {
              select: {
                roomId: true,
                room: {
                  select: {
                    floorId: true,
                    floor: { select: { buildingId: true } },
                  },
                },
              },
            },
          },
        });
        if (
          data.kind === "MAINTENANCE" &&
          data.location !== "PROPERTY" &&
          !assignment
        )
          throw new OperationError(
            "A room must be assigned before choosing this location.",
          );
        const location =
          data.kind === "MAINTENANCE" && assignment
            ? data.location === "BED"
              ? {
                  buildingId: assignment.bed.room.floor.buildingId,
                  floorId: assignment.bed.room.floorId,
                  roomId: assignment.bed.roomId,
                  bedId: assignment.bedId,
                }
              : data.location === "ROOM"
                ? {
                    buildingId: assignment.bed.room.floor.buildingId,
                    floorId: assignment.bed.room.floorId,
                    roomId: assignment.bed.roomId,
                  }
                : {}
            : {};
        const row = await tx.operationalRequest.create({
          data: {
            propertyId: stay.propertyId,
            createdBy: auth.userId,
            tenancyId: stay.id,
            origin: "TENANT",
            kind: data.kind,
            title: data.title,
            description: data.description,
            category: data.category,
            priority: data.priority,
            status: data.kind === "REQUEST" ? "SUBMITTED" : "OPEN",
            ...(data.kind === "MAINTENANCE"
              ? { maintenance: { create: location } }
              : {}),
            ...(data.kind === "COMPLAINT"
              ? { complaint: { create: { confidentiality: "ADMIN_ONLY" } } }
              : {}),
            events: {
              create: {
                actorId: auth.userId,
                type: "CREATED",
                body: "Submitted by you.",
                visibility: "TENANT_VISIBLE",
              },
            },
          },
        });
        await audit("OPERATION_CREATED", "OperationalRequest", row.id);
        return { id: row.id };
      }

      if (data.action === "operation.respond") {
        const row = await tx.operationalRequest.findFirst({
          where: { id: data.id, tenancy: { tenantId: auth.tenantId } },
          select: { id: true, status: true },
        });
        if (!row) throw new AccessError(404);
        if (inactive.includes(row.status))
          throw new OperationError(
            "This request is complete and cannot receive another response.",
          );
        await tx.operationEvent.create({
          data: {
            requestId: row.id,
            actorId: auth.userId,
            type: "TENANT_RESPONSE",
            body: data.body,
            visibility: "TENANT_VISIBLE",
          },
        });
        await tx.operationalRequest.update({
          where: { id: row.id },
          data: { version: { increment: 1 } },
        });
        await audit("OPERATION_COMMENTED", "OperationalRequest", row.id);
        return { id: row.id };
      }

      if (data.action === "leaving.submit") {
        if (stay.lifecycle !== "ACTIVE")
          throw new OperationError(
            "A new leaving notice requires an active stay.",
          );
        const today = businessToday();
        if (
          data.intendedLeavingDate < today ||
          data.expectedCheckoutDate < data.intendedLeavingDate
        )
          throw new OperationError(
            "Checkout must be on or after your intended leaving date, and dates cannot be in the past.",
          );
        const row = await tx.leavingNotice
          .create({
            data: {
              tenancyId: stay.id,
              type: data.type,
              intendedLeavingDate: dateValue(data.intendedLeavingDate),
              expectedCheckoutDate: dateValue(data.expectedCheckoutDate),
              reason: data.reason,
              notes: data.notes,
              events: {
                create: {
                  status: "SUBMITTED",
                  note: "Notice submitted for property review.",
                  actorId: auth.userId,
                  actorType: "TENANT",
                },
              },
            },
          })
          .catch((error: unknown) => {
            if (
              error &&
              typeof error === "object" &&
              "code" in error &&
              error.code === "P2002"
            )
              throw new OperationError(
                "You already have a leaving notice in progress.",
              );
            throw error;
          });
        await tx.tenancy.update({
          where: { id: stay.id },
          data: { lifecycle: "NOTICE_GIVEN" },
        });
        await audit("LEAVING_NOTICE_SUBMITTED", "LeavingNotice", row.id);
        return { id: row.id };
      }

      const row = await tx.leavingNotice.findFirst({
        where: {
          id: data.id,
          status: "SUBMITTED",
          tenancy: { tenantId: auth.tenantId },
        },
      });
      if (!row) throw new AccessError(404);
      await tx.leavingNotice.update({
        where: { id: row.id },
        data: { status: "CANCELLED", version: { increment: 1 } },
      });
      await tx.leavingNoticeEvent.create({
        data: {
          leavingNoticeId: row.id,
          status: "CANCELLED",
          note: "Cancelled by tenant.",
          actorId: auth.userId,
          actorType: "TENANT",
        },
      });
      await tx.tenancy.updateMany({
        where: { id: row.tenancyId, lifecycle: "NOTICE_GIVEN" },
        data: { lifecycle: "ACTIVE" },
      });
      await audit("LEAVING_NOTICE_CANCELLED", "LeavingNotice", row.id);
      return { id: row.id };
    },
    { isolationLevel: "Serializable" },
  );
}
