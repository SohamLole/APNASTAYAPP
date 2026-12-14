import { z } from "zod";
import { emailSchema } from "@/domain/auth/schemas";
import {
  CLOUDINARY_COVER_PATTERN,
  PUBLIC_COVER_PATTERN,
} from "@/domain/discovery/public-property";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);
export const propertyLocationUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .nullish()
  .transform((value) => value || null)
  .refine(
    (value) => {
      if (!value) return true;
      try {
        const url = new URL(value);
        return url.protocol === "https:" || url.protocol === "http:";
      } catch {
        return false;
      }
    },
    { message: "Enter a valid http or https location link." },
  );
const name = z.string().trim().min(2).max(160);
const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(80);
const money = z
  .string()
  .regex(/^\d{1,9}(?:\.\d{1,2})?$/)
  .transform((v) => {
    const [rupees, paise = ""] = v.split(".");
    return BigInt(rupees) * 100n + BigInt(paise.padEnd(2, "0"));
  });
const nonNegativeMoney = money.refine((value) => value >= 0n);

export const propertyLayoutUnitSchema = z
  .object({
    floorName: z.string().trim().min(1).max(80),
    floorNumber: z.number().int().min(-10).max(200),
    unitName: z.string().trim().min(1).max(80),
    kind: z.enum(["ROOM", "FLAT"]),
    monthlyRent: money.refine((value) => value > 0n),
    dailyRent: nonNegativeMoney,
    deposit: nonNegativeMoney,
    maintenance: nonNegativeMoney,
    bedCodes: z
      .array(z.string().trim().min(1).max(80))
      .min(1)
      .max(100)
      .refine((values) => new Set(values).size === values.length, {
        message: "Bed labels must be unique inside each room or flat.",
      }),
  })
  .strict();
export const partnerLayoutUnitSchema = propertyLayoutUnitSchema.extend({
  buildingId: z.uuid(),
});

export const partnerRegistrationSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: emailSchema,
    serviceMode: z.enum(["MANAGEMENT", "LISTING_ONLY"]).default("MANAGEMENT"),
  })
  .strict();

export const organizationSchema = z
  .object({
    brandName: name,
    legalName: name,
    businessEmail: emailSchema,
    billingEmail: emailSchema,
    phone: z
      .string()
      .trim()
      .regex(/^\+[1-9]\d{7,14}$/),
    addressLine1: optional(240),
    addressLine2: optional(240),
    city: optional(120),
    state: optional(120),
    postalCode: optional(20),
    authorizedRepresentative: optional(120),
  })
  .strict();
export const partnerPropertySchema = z
  .object({
    name,
    addressLine1: optional(240),
    addressLine2: optional(240),
    locality: optional(120),
    city: optional(120),
    state: optional(120),
    postalCode: optional(20),
    locationUrl: propertyLocationUrlSchema,
    showFullAddressPublicly: z.boolean().default(false),
    subscriptionTenantLimit: z.number().int().min(1).max(10000).default(50),
    status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
  })
  .strict();
export const partnerPropertyCreateSchema = partnerPropertySchema.extend({
  buildingName: z.string().trim().min(1).max(80),
  buildingCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9_-]{0,39}$/),
  units: z.array(propertyLayoutUnitSchema).min(1).max(500),
  amenityIds: z.array(z.uuid()).max(100).default([]),
});

export const partnerRoomPricingSchema = z
  .object({
    roomId: z.uuid(),
    kind: z.enum(["ROOM", "FLAT"]),
    monthlyRent: money.refine((value) => value > 0n),
    dailyRent: nonNegativeMoney,
    deposit: nonNegativeMoney,
    maintenance: nonNegativeMoney,
  })
  .strict();
export const listingSchema = z
  .object({
    slug,
    publicLocationLabel: optional(160),
    shortDescription: optional(320),
    description: optional(12000),
  })
  .strict();
export const offeringSchema = z
  .object({
    slug,
    name,
    sharingCapacity: z.number().int().min(1).max(100),
    monthlyRent: money.refine((v) => v > 0n),
    dailyRent: nonNegativeMoney,
    deposit: money.refine((v) => v >= 0n),
    maintenance: nonNegativeMoney,
    availableBeds: z.number().int().min(0).max(10000),
    totalBeds: z.number().int().min(0).max(10000),
  })
  .strict()
  .refine((v) => v.availableBeds <= v.totalBeds, {
    path: ["availableBeds"],
    message: "Available beds cannot exceed total beds.",
  });
export const amenitySchema = z
  .object({ amenityIds: z.array(z.uuid()).max(100) })
  .strict();
export const ruleSchema = z
  .object({ title: name, description: z.string().trim().min(1).max(2000) })
  .strict();
export const mediaSchema = z
  .object({
    storageKey: z
      .string()
      .max(200)
      .refine(
        (key) =>
          PUBLIC_COVER_PATTERN.test(key) || CLOUDINARY_COVER_PATTERN.test(key),
        "Invalid property photo URL.",
      ),
    altText: z.string().trim().min(2).max(320),
    category: z.enum([
      "EXTERIOR",
      "ROOM",
      "COMMON_AREA",
      "KITCHEN",
      "BATHROOM",
      "AMENITY",
      "OTHER",
    ]),
    isCover: z.boolean().default(false),
  })
  .strict();
export const listingActionSchema = z
  .object({ action: z.enum(["publish", "pause", "archive", "draft"]) })
  .strict();
export const planRequestSchema = z.object({ planId: z.uuid() }).strict();
export const memberInviteSchema = z
  .object({ name: z.string().trim().min(2).max(120), email: emailSchema })
  .strict();
export const partnerAdminInviteSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: emailSchema,
    propertyId: z.uuid(),
  })
  .strict();
export const partnerSettingsSchema = z
  .object({ name: z.string().trim().min(2).max(120) })
  .strict();
export const subscriptionAdminSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("activate") }).strict(),
  z.object({ action: z.literal("suspend") }).strict(),
  z.object({ action: z.literal("cancel") }).strict(),
  z.object({ action: z.literal("change-plan"), planId: z.uuid() }).strict(),
]);
