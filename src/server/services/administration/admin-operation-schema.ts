import "server-only";
import { z } from "zod";
import { inr } from "@/shared/money";

const id = z.uuid();
const name = z.string().trim().min(1).max(80);
const order = z.number().int().min(-1000).max(1000);
const rent = z
  .string()
  .regex(/^\d{1,9}(\.\d{1,2})?$/)
  .refine((v) => inr(v).paise > 0n)
  .nullable();
const deposit = z
  .string()
  .regex(/^\d{1,9}(\.\d{1,2})?$/)
  .nullable();
const day = z.iso.date();
const resource = { id: id.optional() };
export const operationSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("building.save"),
      ...resource,
      name,
      code: name,
      sortOrder: order,
      status: z.enum(["ACTIVE", "INACTIVE"]),
    })
    .strict(),
  z
    .object({
      action: z.literal("floor.save"),
      ...resource,
      buildingId: id,
      name,
      number: z.number().int().min(-10).max(200),
      sortOrder: order,
      status: z.enum(["ACTIVE", "INACTIVE"]),
    })
    .strict(),
  z
    .object({
      action: z.literal("roomType.create"),
      name,
      slug: z.string().regex(/^[a-z0-9-]{1,80}$/),
      sharingCapacity: z.number().int().min(1).max(20),
    })
    .strict(),
  z
    .object({
      action: z.literal("room.save"),
      ...resource,
      floorId: id,
      roomTypeId: id,
      name,
      capacity: z.number().int().min(1).max(20),
      monthlyRent: rent,
      deposit,
      status: z.enum(["ACTIVE", "MAINTENANCE", "UNAVAILABLE", "INACTIVE"]),
      amenityIds: z.array(id).max(30),
      isPublic: z.boolean(),
    })
    .strict(),
  z
    .object({
      action: z.literal("bed.save"),
      ...resource,
      roomId: id,
      bedCode: name,
      sortOrder: order,
      status: z.enum(["VACANT", "MAINTENANCE", "UNAVAILABLE"]),
    })
    .strict(),
  z
    .object({
      action: z.literal("booking.create"),
      tenancyId: id,
      roomTypeId: id,
      bedId: id.nullable(),
      plannedCheckIn: day,
      expectedCheckoutDate: day.nullable(),
    })
    .strict(),
  z.object({ action: z.literal("booking.assign"), id, bedId: id }).strict(),
  z
    .object({
      action: z.literal("booking.transition"),
      id,
      status: z.enum(["CONFIRMED", "CANCELLED", "EXPIRED"]),
    })
    .strict(),
  z
    .object({
      action: z.literal("booking.checkin"),
      id,
      bedId: id.optional(),
      date: day,
    })
    .strict(),
  z.object({ action: z.literal("tenancy.checkout"), id, date: day }).strict(),
  z.object({ action: z.literal("invitation.cancel"), id }).strict(),
]);
export type Operation = z.infer<typeof operationSchema>;
