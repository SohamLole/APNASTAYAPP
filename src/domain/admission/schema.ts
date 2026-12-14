import { z } from "zod";
export const invitationToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const text = (max: number) => z.string().trim().min(2).max(max);
const phone = z
  .string()
  .trim()
  .regex(/^\+?[1-9][\d ()-]{7,24}$/, "Enter a valid phone number.");
export const registrationDetails = z
  .object({
    fullName: text(120),
    phone,
    permanentAddress: text(1000),
    previousAddress: text(1000),
    dateOfBirth: z.iso
      .date()
      .refine(
        (date) =>
          date >= "1900-01-01" && date < new Date().toISOString().slice(0, 10),
        "Enter a date of birth in the past, from 1900 onwards.",
      ),
    companyName: text(160),
    companyAddress: text(1000),
    companyPhone: phone,
    companyEmail: z.email().max(254),
    designation: text(120),
  })
  .strict();
export const admissionInput = registrationDetails
  .extend({
    aadhaarNumber: z.string().regex(/^[2-9]\d{11}$/),
    photoId: z.uuid(),
    signatureId: z.uuid(),
    aadhaarPhotoId: z.uuid(),
    employmentPhotoId: z.uuid(),
    termsRevision: z.number().int().positive(),
    agreed: z.literal(true),
  })
  .strict();
export const admissionSettingsInput = z
  .object({
    terms: z.string().trim().min(10).max(50000),
    ownerName: text(160),
    phone,
    email: z.union([z.email().max(254), z.literal("")]),
    revision: z.number().int().nonnegative(),
  })
  .strict();
export const uploadSlots = [
  "photo",
  "signature",
  "aadhaar",
  "employment",
  "owner-photo",
  "owner-signature",
] as const;
export type AdmissionInput = z.infer<typeof admissionInput>;
export type RegistrationDetails = z.infer<typeof registrationDetails>;
