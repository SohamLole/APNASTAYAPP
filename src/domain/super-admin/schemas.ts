import { z } from "zod";
import {
  propertyLayoutUnitSchema,
  propertyLocationUrlSchema,
} from "@/domain/partner/schemas";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

export const propertyCreateSchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9][A-Z0-9_-]{2,39}$/),
    addressLine1: optionalText(240),
    addressLine2: optionalText(240),
    locality: optionalText(120),
    city: optionalText(120),
    state: optionalText(120),
    postalCode: optionalText(20),
    locationUrl: propertyLocationUrlSchema,
    publishListing: z.boolean().optional(),
    timeZone: z.string().trim().min(3).max(80).default("Asia/Kolkata"),
    proration: z.enum(["FULL_MONTH", "DAILY_PRORATION"]),
    dueDay: z.coerce.number().int().min(1).max(28),
    buildingName: z.string().trim().min(1).max(80),
    buildingCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9][A-Z0-9_-]{0,39}$/),
    units: z.array(propertyLayoutUnitSchema).min(1).max(500),
    amenityIds: z.array(z.uuid()).max(100).default([]),
  })
  .strict()
  .superRefine((value, context) => {
    try {
      new Intl.DateTimeFormat("en-IN", { timeZone: value.timeZone });
    } catch {
      context.addIssue({
        code: "custom",
        path: ["timeZone"],
        message: "Invalid time zone",
      });
    }
  });

export const propertyUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    status: z.enum(["ACTIVE", "INACTIVE"]),
    addressLine1: optionalText(240),
    addressLine2: optionalText(240),
    locality: optionalText(120),
    city: optionalText(120),
    state: optionalText(120),
    postalCode: optionalText(20),
    locationUrl: propertyLocationUrlSchema,
    showFullAddressPublicly: z.boolean(),
    publishListing: z.boolean().optional(),
    timeZone: z.string().trim().min(3).max(80),
    proration: z.enum(["FULL_MONTH", "DAILY_PRORATION"]),
    dueDay: z.coerce.number().int().min(1).max(28),
  })
  .strict()
  .superRefine((value, context) => {
    try {
      new Intl.DateTimeFormat("en-IN", { timeZone: value.timeZone });
    } catch {
      context.addIssue({
        code: "custom",
        path: ["timeZone"],
        message: "Invalid time zone",
      });
    }
  });

export const adminAccountActionSchema = z
  .object({ action: z.literal("suspend") })
  .strict();

export const invitationActionSchema = z
  .object({ action: z.literal("cancel") })
  .strict();
