import { z } from "zod";
import { categories, priorities, type Kind } from "@/domain/operations/domain";

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);
const optionalDate = z
  .union([z.iso.date(), z.literal("")])
  .transform((value) => value || null);

export const tenantActionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("profile.update"),
      name: text(160),
      phone: optionalText(30).refine(
        (value) => !value || /^[+\d ()-]{5,30}$/.test(value),
        "Enter a valid phone number.",
      ),
      dateOfBirth: optionalDate,
      gender: optionalText(40),
      permanentAddress: optionalText(1000),
      previousAddress: optionalText(1000),
      companyName: optionalText(160),
      employeeId: optionalText(80),
      designation: optionalText(120),
      officeAddress: optionalText(1000),
      officeContact: optionalText(120),
      joiningDate: optionalDate,
      emergencyName: optionalText(160),
      emergencyRelationship: optionalText(80),
      emergencyPhone: optionalText(30).refine(
        (value) => !value || /^[+\d ()-]{5,30}$/.test(value),
        "Enter a valid emergency phone number.",
      ),
      emergencyAddress: optionalText(1000),
    })
    .strict(),
  z
    .object({
      action: z.literal("operation.create"),
      kind: z.enum(["MAINTENANCE", "COMPLAINT", "REQUEST"]),
      title: text(160),
      description: text(4000),
      category: text(40),
      priority: z.enum(priorities).default("NORMAL"),
      location: z.enum(["BED", "ROOM", "PROPERTY"]).default("ROOM"),
    })
    .strict()
    .superRefine((value, context) => {
      if (
        !(categories[value.kind] as readonly string[]).includes(value.category)
      )
        context.addIssue({
          code: "custom",
          message: "Choose a valid category.",
        });
      if (value.kind !== "MAINTENANCE" && value.location !== "ROOM")
        context.addIssue({
          code: "custom",
          message: "Location applies to maintenance only.",
        });
    }),
  z
    .object({
      action: z.literal("operation.respond"),
      id: z.uuid(),
      body: text(2000),
    })
    .strict(),
  z
    .object({
      action: z.literal("leaving.submit"),
      type: z.enum(["END_OF_STAY", "EARLY_EXIT", "OTHER"]),
      intendedLeavingDate: z.iso.date(),
      expectedCheckoutDate: z.iso.date(),
      reason: optionalText(500),
      notes: optionalText(2000),
    })
    .strict(),
  z.object({ action: z.literal("leaving.cancel"), id: z.uuid() }).strict(),
]);

export type TenantAction = z.infer<typeof tenantActionSchema>;
export const tenantOperationCategories = categories;
export const tenantKindName: Record<Kind, string> = {
  MAINTENANCE: "Maintenance",
  COMPLAINT: "Complaint",
  REQUEST: "Other request",
};

export const leavingTransitions = {
  SUBMITTED: ["UNDER_REVIEW", "CANCELLED"],
  UNDER_REVIEW: ["APPROVED", "REJECTED", "CANCELLED"],
  APPROVED: ["CHECKOUT_SCHEDULED", "CANCELLED"],
  REJECTED: [],
  CHECKOUT_SCHEDULED: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
} as const;
