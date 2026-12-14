import { z } from "zod";
import { admissionInput } from "@/domain/admission/schema";

export const emailSchema = z
  .email()
  .max(254)
  .transform((value) => value.trim().toLowerCase());
export const loginSchema = z
  .object({ email: emailSchema, password: z.string().min(1).max(128) })
  .strict();
export const activationSchema = z
  .object({
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    password: z.string().min(15).max(128),
    admission: admissionInput.optional(),
  })
  .strict();
const person = { name: z.string().trim().min(2).max(120), email: emailSchema };
export const adminInvitationSchema = z
  .object({ ...person, propertyId: z.uuid() })
  .strict();
export const tenantInvitationSchema = z
  .object({
    ...person,
    phone: z
      .string()
      .regex(/^\+[1-9]\d{7,14}$/)
      .optional(),
    expectedCheckIn: z.iso.date().optional(),
    expectedCheckoutDate: z.iso.date().optional(),
    payerType: z.enum(["TENANT", "CORPORATE", "SPLIT"]).optional(),
  })
  .strict()
  .refine(
    (data) =>
      !data.expectedCheckoutDate ||
      !data.expectedCheckIn ||
      data.expectedCheckoutDate > data.expectedCheckIn,
    { message: "Expected checkout must follow check-in." },
  );
