import { z } from "zod";
import {
  kinds,
  priorities,
  categories,
  staffRoles,
  documentCategories,
} from "./domain";
const id = z.uuid(),
  optionalId = id.nullable().optional();
const text = (max: number) => z.string().trim().min(1).max(max);
const version = z.number().int().positive();
const location = {
  buildingId: optionalId,
  floorId: optionalId,
  roomId: optionalId,
  bedId: optionalId,
};
const noticeFields = {
  title: text(160),
  body: text(4000),
  priority: z.enum(["GENERAL", "IMPORTANT", "URGENT"]),
  audience: z.enum(["ALL_ACTIVE_TENANTS", "BUILDING", "FLOOR", "ROOM"]),
  buildingId: optionalId,
  floorId: optionalId,
  roomId: optionalId,
  acknowledgementRequired: z.boolean().default(false),
  expiresAt: z.iso.datetime({ offset: true }).nullable().optional(),
};
export const operationsSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("request.create"),
      key: id,
      kind: z.enum(kinds),
      title: text(160),
      description: text(4000),
      category: text(40),
      priority: z.enum(priorities),
      tenancyId: optionalId,
      reportedStaffId: optionalId,
      ...location,
    })
    .strict()
    .superRefine((v, c) => {
      if (!(categories[v.kind] as readonly string[]).includes(v.category))
        c.addIssue({
          code: "custom",
          message: "Choose a category for this module.",
        });
      if (
        v.kind !== "MAINTENANCE" &&
        Object.keys(location).some((k) => v[k as keyof typeof location])
      )
        c.addIssue({
          code: "custom",
          message: "Location belongs to maintenance.",
        });
      if (v.tenancyId && v.reportedStaffId)
        c.addIssue({ code: "custom", message: "Choose one requester." });
    }),
  z
    .object({
      action: z.literal("request.transition"),
      key: id,
      id,
      version,
      status: text(30),
      reason: text(2000).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("request.assign"),
      key: id,
      id,
      version,
      staffId: optionalId,
    })
    .strict(),
  z
    .object({
      action: z.literal("request.priority"),
      key: id,
      id,
      version,
      priority: z.enum(priorities),
    })
    .strict(),
  z
    .object({
      action: z.literal("request.schedule"),
      key: id,
      id,
      version,
      scheduledAt: z.iso.datetime({ offset: true }),
    })
    .strict(),
  z
    .object({
      action: z.literal("request.comment"),
      key: id,
      id,
      version,
      body: text(2000),
      visibility: z.enum(["INTERNAL_ONLY", "TENANT_VISIBLE"]),
    })
    .strict(),
  z
    .object({
      action: z.literal("request.bed"),
      key: id,
      id,
      version,
      blocked: z.boolean(),
      reason: text(500),
    })
    .strict(),
  z
    .object({
      action: z.literal("staff.save"),
      key: id,
      id: id.optional(),
      version: version.optional(),
      name: text(160),
      role: z.enum(staffRoles),
      employmentStatus: z.enum(["ACTIVE", "INACTIVE", "LEFT"]),
      phone: z
        .string()
        .trim()
        .regex(/^[+\d ()-]{5,30}$/)
        .nullable()
        .optional(),
      email: z.email().max(254).nullable().optional(),
      joinedOn: z.iso.date().nullable().optional(),
      leftOn: z.iso.date().nullable().optional(),
      notes: text(2000).nullable().optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("notice.save"),
      key: id,
      id: id.optional(),
      version: version.optional(),
      ...noticeFields,
    })
    .strict(),
  z
    .object({ action: z.literal("notice.publish"), key: id, id, version })
    .strict(),
  z
    .object({ action: z.literal("notice.archive"), key: id, id, version })
    .strict(),
]);
export type OperationsInput = z.infer<typeof operationsSchema>;
export const documentInput = z
  .object({
    category: z.enum(documentCategories),
    tenancyId: optionalId,
    requestId: optionalId,
    expenseId: optionalId,
    billId: optionalId,
    staffId: optionalId,
    salaryId: optionalId,
  })
  .strict();
export type DocumentInput = z.infer<typeof documentInput>;
