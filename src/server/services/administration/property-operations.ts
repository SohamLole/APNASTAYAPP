import { operationSchema } from "@/server/services/administration/admin-operation-schema";
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { requirePropertyAdmin } from "@/server/authorization/guards";
import { adminTransaction } from "./property-transaction";
import {
  canChangeBooking,
  dateValue,
  businessToday,
} from "@/domain/admin/domain";
import { AccessError, OperationError } from "@/server/security/errors";
import { consumeLimit } from "@/server/security/rate-limit";
import { inr } from "@/shared/money";
import { writeAudit } from "@/server/audit/service";
import { snapshotCheckinRent } from "../finance/rent";

type Tx = Prisma.TransactionClient;
const roomScope = (propertyId: string) => ({
  floor: { building: { propertyId } },
});
async function scopedRoom(tx: Tx, id: string, propertyId: string) {
  const row = await tx.room.findFirst({
    where: { id, ...roomScope(propertyId) },
    include: { beds: { select: { id: true } } },
  });
  if (!row) throw new AccessError(404);
  return row;
}
async function eligibleBed(
  tx: Tx,
  id: string,
  propertyId: string,
  roomTypeId: string,
  bookingId?: string,
) {
  const bed = await tx.bed.findFirst({
    where: { id, room: roomScope(propertyId) },
    select: { id: true, room: { select: { roomTypeId: true } } },
  });
  if (!bed) throw new AccessError(404);
  if (bed.room.roomTypeId !== roomTypeId)
    throw new OperationError("Choose a bed matching the requested room type.");
  const state = await tx.bedAvailability.findUniqueOrThrow({
    where: { bedId: id },
  });
  const ownHold =
    state.state === "RESERVED" &&
    bookingId &&
    (await tx.booking.findFirst({
      where: { id: bookingId, propertyId, bedId: id, status: "CONFIRMED" },
      select: { id: true },
    }));
  if (state.state !== "VACANT" && !ownHold)
    throw new OperationError(
      "This bed is occupied, reserved by another booking, or unavailable. Choose another available bed.",
    );
  return bed;
}
async function assertFree(tx: Tx, propertyId: string, bedIds: string[]) {
  if (
    bedIds.length &&
    (await tx.bedAvailability.count({
      where: {
        propertyId,
        bedId: { in: bedIds },
        state: { in: ["OCCUPIED", "RESERVED"] },
      },
    }))
  )
    throw new OperationError(
      "Occupied or reserved inventory cannot be archived or blocked. Complete the stay or cancel the reservation first.",
    );
}
export async function runAdminOperation(input: unknown) {
  const scope = await requirePropertyAdmin();
  const data = operationSchema.parse(input);
  await consumeLimit("admin-operation", scope.userId, 180, 3600);
  return adminTransaction(scope, async (tx, propertyId) => {
    const property = await tx.property.findUnique({
      where: { id: propertyId },
      select: { ownershipType: true },
    });
    if (
      property &&
      [
        "building.save",
        "floor.save",
        "roomType.create",
        "room.save",
        "bed.save",
      ].includes(data.action)
    )
      throw new OperationError(
        "The Super Admin or partner owner controls this PG's building, room/flat, bed and pricing layout. Property Admins can manage occupancy and daily operations without changing that commercial setup.",
      );
    const audit = (
      action: Parameters<typeof writeAudit>[1]["action"],
      subjectType: Parameters<typeof writeAudit>[1]["subjectType"],
      subjectId: string,
    ) =>
      writeAudit(tx, {
        actorId: scope.userId,
        propertyId,
        action,
        subjectType,
        subjectId,
      });
    if (data.action === "building.save") {
      if (
        data.id &&
        !(await tx.building.findFirst({
          where: { id: data.id, propertyId },
          select: { id: true },
        }))
      )
        throw new AccessError(404);
      if (data.id && data.status !== "ACTIVE")
        await assertFree(
          tx,
          propertyId,
          (
            await tx.bed.findMany({
              where: { room: { floor: { buildingId: data.id } } },
              select: { id: true },
            })
          ).map((b) => b.id),
        );
      const fields = {
        name: data.name,
        code: data.code,
        sortOrder: data.sortOrder,
        status: data.status,
      };
      const row = data.id
        ? await tx.building.update({ where: { id: data.id }, data: fields })
        : await tx.building.create({ data: { ...fields, propertyId } });
      await audit(
        data.id ? "BUILDING_EDITED" : "BUILDING_CREATED",
        "Building",
        row.id,
      );
      return { id: row.id };
    }
    if (data.action === "floor.save") {
      if (
        !(await tx.building.findFirst({
          where: { id: data.buildingId, propertyId },
          select: { id: true },
        }))
      )
        throw new AccessError(404);
      if (
        data.id &&
        !(await tx.floor.findFirst({
          where: {
            id: data.id,
            buildingId: data.buildingId,
            building: { propertyId },
          },
          select: { id: true },
        }))
      )
        throw new AccessError(404);
      if (data.id && data.status !== "ACTIVE")
        await assertFree(
          tx,
          propertyId,
          (
            await tx.bed.findMany({
              where: { room: { floorId: data.id } },
              select: { id: true },
            })
          ).map((b) => b.id),
        );
      const fields = {
        name: data.name,
        number: data.number,
        sortOrder: data.sortOrder,
        status: data.status,
      };
      const row = data.id
        ? await tx.floor.update({ where: { id: data.id }, data: fields })
        : await tx.floor.create({
            data: { ...fields, buildingId: data.buildingId },
          });
      await audit(data.id ? "FLOOR_EDITED" : "FLOOR_CREATED", "Floor", row.id);
      return { id: row.id };
    }
    if (data.action === "roomType.create") {
      const row = await tx.roomType.create({
        data: {
          propertyId,
          name: data.name,
          slug: data.slug,
          sharingCapacity: data.sharingCapacity,
        },
      });
      await audit("ROOM_TYPE_CREATED", "RoomType", row.id);
      return { id: row.id };
    }
    if (data.action === "room.save") {
      const [floor, type] = await Promise.all([
        tx.floor.findFirst({
          where: { id: data.floorId, building: { propertyId } },
          select: { id: true },
        }),
        tx.roomType.findFirst({
          where: { id: data.roomTypeId, propertyId },
          select: { id: true, sharingCapacity: true },
        }),
      ]);
      if (!floor || !type) throw new AccessError(404);
      const current = data.id
        ? await scopedRoom(tx, data.id, propertyId)
        : null;
      if (current && current.floorId !== data.floorId)
        throw new OperationError(
          "Room location cannot be changed. Create inventory in the correct floor.",
        );
      if (current && current.beds.length > data.capacity)
        throw new OperationError(
          "Capacity cannot be lower than the configured bed count. Beds are never silently removed.",
        );
      if (type.sharingCapacity !== data.capacity)
        throw new OperationError(
          "Capacity must match the selected room type. Choose or create a matching type.",
        );
      if (current && data.status !== "ACTIVE")
        await assertFree(
          tx,
          propertyId,
          current.beds.map((b) => b.id),
        );
      if (
        current &&
        current.roomTypeId !== data.roomTypeId &&
        (await tx.booking.count({ where: { bed: { roomId: current.id } } }))
      )
        throw new OperationError(
          "This room type is referenced by booking history and cannot be changed.",
        );
      if (
        (await tx.propertyAmenity.count({
          where: { propertyId, amenityId: { in: data.amenityIds } },
        })) !== new Set(data.amenityIds).size
      )
        throw new OperationError(
          "Choose amenities configured for this property.",
        );
      const fields = {
        name: data.name,
        capacity: data.capacity,
        roomTypeId: data.roomTypeId,
        status: data.status,
        isPublic: data.isPublic,
        monthlyRentPaise:
          data.monthlyRent === null ? null : inr(data.monthlyRent).paise,
        depositPaise: data.deposit === null ? null : inr(data.deposit).paise,
      };
      const row = current
        ? await tx.room.update({ where: { id: current.id }, data: fields })
        : await tx.room.create({ data: { ...fields, floorId: data.floorId } });
      await tx.roomAmenity.deleteMany({ where: { roomId: row.id } });
      await tx.roomAmenity.createMany({
        data: [...new Set(data.amenityIds)].map((amenityId) => ({
          roomId: row.id,
          amenityId,
        })),
      });
      await audit(current ? "ROOM_EDITED" : "ROOM_CREATED", "Room", row.id);
      return { id: row.id };
    }
    if (data.action === "bed.save") {
      const room = await scopedRoom(tx, data.roomId, propertyId);
      const current = data.id
        ? await tx.bed.findFirst({ where: { id: data.id, roomId: room.id } })
        : null;
      if (data.id && !current) throw new AccessError(404);
      if (!data.id && room.beds.length >= room.capacity)
        throw new OperationError(
          "This room is at its configured bed capacity.",
        );
      if (current && data.status !== "VACANT")
        await assertFree(tx, propertyId, [current.id]);
      const fields = {
        bedCode: data.bedCode,
        sortOrder: data.sortOrder,
        status: data.status,
      };
      const row = current
        ? await tx.bed.update({ where: { id: current.id }, data: fields })
        : await tx.bed.create({ data: { ...fields, roomId: room.id } });
      await audit(current ? "BED_EDITED" : "BED_CREATED", "Bed", row.id);
      if (current && current.status !== data.status)
        await audit("BED_AVAILABILITY_CHANGED", "Bed", row.id);
      return { id: row.id };
    }
    if (data.action === "booking.create") {
      const stay = await tx.tenancy.findFirst({
        where: { id: data.tenancyId, propertyId },
        select: { id: true, startedAt: true, endedAt: true, lifecycle: true },
      });
      if (
        !stay ||
        !(await tx.roomType.findFirst({
          where: { id: data.roomTypeId, propertyId },
          select: { id: true },
        }))
      )
        throw new AccessError(404);
      if (
        stay.startedAt ||
        stay.endedAt ||
        ["SUSPENDED", "CHECKED_OUT"].includes(stay.lifecycle)
      )
        throw new OperationError(
          "Choose a stay that has not checked in or ended.",
        );
      if (
        data.expectedCheckoutDate &&
        data.expectedCheckoutDate <= data.plannedCheckIn
      )
        throw new OperationError(
          "Expected checkout must be after planned check-in.",
        );
      if (data.bedId)
        await eligibleBed(tx, data.bedId, propertyId, data.roomTypeId);
      const dates = {
        plannedCheckIn: dateValue(data.plannedCheckIn),
        expectedCheckoutDate: data.expectedCheckoutDate
          ? dateValue(data.expectedCheckoutDate)
          : null,
      };
      const row = await tx.booking.create({
        data: {
          propertyId,
          tenancyId: stay.id,
          roomTypeId: data.roomTypeId,
          bedId: data.bedId,
          ...dates,
          source: "ADMIN",
          createdBy: scope.userId,
        },
      });
      await tx.tenancy.update({
        where: { id: stay.id },
        data: {
          expectedCheckIn: dates.plannedCheckIn,
          expectedCheckoutDate: dates.expectedCheckoutDate,
        },
      });
      await audit("BOOKING_CREATED", "Booking", row.id);
      if (data.bedId) await audit("BED_ASSIGNED", "Booking", row.id);
      return { id: row.id };
    }
    if (data.action === "tenancy.checkout") {
      const stay = await tx.tenancy.findFirst({
        where: { id: data.id, propertyId },
        include: {
          bedAssignments: { where: { endsOn: null }, select: { id: true } },
          booking: { select: { id: true, status: true } },
        },
      });
      if (!stay) throw new AccessError(404);
      if (
        !stay.startedAt ||
        stay.endedAt ||
        !stay.actualCheckInDate ||
        !stay.bedAssignments.length
      )
        throw new OperationError(
          "Only an active, assigned stay can be checked out. This stay may already have ended.",
        );
      if (
        data.date > businessToday() ||
        dateValue(data.date) < stay.actualCheckInDate
      )
        throw new OperationError(
          "Checkout must be between check-in and today.",
        );
      await tx.bedAssignment.update({
        where: { id: stay.bedAssignments[0].id },
        data: { endsOn: dateValue(data.date) },
      });
      await tx.tenancy.update({
        where: { id: stay.id },
        data: {
          lifecycle: "CHECKED_OUT",
          endedAt: new Date(),
          actualCheckoutDate: dateValue(data.date),
        },
      });
      if (stay.booking) {
        if (stay.booking.status !== "CHECKED_IN")
          throw new OperationError(
            "The booking is not checked in. Refresh the stay before continuing.",
          );
        await tx.booking.update({
          where: { id: stay.booking.id },
          data: { status: "CHECKED_OUT" },
        });
      }
      await audit("TENANT_CHECKED_OUT", "Tenancy", stay.id);
      return { id: stay.id };
    }
    if (data.action === "invitation.cancel") {
      const invitation = await tx.invitation.findFirst({
        where: { id: data.id, propertyId, kind: "TENANT" },
        select: { id: true, consumedAt: true, revokedAt: true },
      });
      if (!invitation) throw new AccessError(404);
      if (invitation.consumedAt || invitation.revokedAt)
        throw new OperationError(
          "This invitation has already been completed or cancelled.",
        );
      const cancelled = await tx.invitation.updateMany({
        where: { id: invitation.id, consumedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (cancelled.count !== 1)
        throw new OperationError(
          "This invitation was completed or cancelled before your change. Refresh the resident profile.",
        );
      await audit("INVITATION_CANCELLED", "Invitation", invitation.id);
      return { id: invitation.id };
    }
    const booking = await tx.booking.findFirst({
      where: { id: data.id, propertyId },
      include: {
        tenancy: {
          include: {
            tenant: {
              select: {
                id: true,
                user: { select: { status: true, emailVerified: true } },
              },
            },
          },
        },
      },
    });
    if (!booking) throw new AccessError(404);
    if (data.action === "booking.assign") {
      if (!["PENDING", "CONFIRMED"].includes(booking.status))
        throw new OperationError(
          "Beds can be assigned only to pending or confirmed bookings.",
        );
      await eligibleBed(
        tx,
        data.bedId,
        propertyId,
        booking.roomTypeId,
        booking.id,
      );
      await tx.booking.update({
        where: { id: booking.id },
        data: { bedId: data.bedId },
      });
      await audit("BED_ASSIGNED", "Booking", booking.id);
    } else if (data.action === "booking.transition") {
      if (!canChangeBooking(booking.status, data.status))
        throw new OperationError(
          "This booking cannot move to that state. Refresh it to see the available actions.",
        );
      if (data.status === "CONFIRMED" && booking.bedId)
        await eligibleBed(
          tx,
          booking.bedId,
          propertyId,
          booking.roomTypeId,
          booking.id,
        );
      await tx.booking.update({
        where: { id: booking.id },
        data: { status: data.status },
      });
      await audit(
        data.status === "CONFIRMED"
          ? "BOOKING_CONFIRMED"
          : data.status === "CANCELLED"
            ? "BOOKING_CANCELLED"
            : "BOOKING_EXPIRED",
        "Booking",
        booking.id,
      );
    } else if (data.action === "booking.checkin") {
      if (booking.status !== "CONFIRMED")
        throw new OperationError(
          "Confirm this booking before check-in. Cancelled and completed bookings cannot check in.",
        );
      const stay = booking.tenancy;
      if (
        stay.startedAt ||
        stay.endedAt ||
        ["SUSPENDED", "CHECKED_OUT"].includes(stay.lifecycle) ||
        stay.tenant.user.status !== "ENABLED" ||
        !stay.tenant.user.emailVerified
      )
        throw new OperationError(
          "The resident must activate their account and verify their email before check-in. Suspended or ended stays cannot check in.",
        );
      // Readiness boundary: verified email + enabled account; identity verification is
      // independently displayed and is never promoted or fabricated by this operation.
      if (
        data.date > businessToday() ||
        (booking.expectedCheckoutDate &&
          dateValue(data.date) >= booking.expectedCheckoutDate)
      )
        throw new OperationError(
          "Check-in cannot be in the future or on/after expected checkout.",
        );
      const bedId = data.bedId ?? booking.bedId;
      if (!bedId)
        throw new OperationError("Choose an available bed before check-in.");
      await eligibleBed(tx, bedId, propertyId, booking.roomTypeId, booking.id);
      await tx.$queryRaw`SELECT id FROM "TenantProfile" WHERE id = ${stay.tenantId} FOR UPDATE`;
      if (
        await tx.tenancy.count({
          where: {
            tenantId: stay.tenantId,
            startedAt: { not: null },
            endedAt: null,
          },
        })
      )
        throw new OperationError(
          "This resident already has an active stay. Complete checkout first.",
        );
      await tx.booking.update({
        where: { id: booking.id },
        data: { status: "CHECKED_IN", bedId },
      });
      await tx.tenancy.update({
        where: { id: stay.id },
        data: {
          lifecycle: "ACTIVE",
          startedAt: new Date(),
          actualCheckInDate: dateValue(data.date),
        },
      });
      const assignment = await tx.bedAssignment.create({
        data: { tenancyId: stay.id, bedId, startsOn: dateValue(data.date) },
      });
      await snapshotCheckinRent(
        tx,
        stay.id,
        bedId,
        dateValue(data.date),
        scope.userId,
      );
      await audit("BED_ASSIGNED", "BedAssignment", assignment.id);
      await audit("TENANT_CHECKED_IN", "Tenancy", stay.id);
    }
    return { id: booking.id };
  });
}
