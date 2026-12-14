import { z } from "zod";
import { emailSchema } from "@/domain/auth/schemas";
import { PUBLIC_SLUG_PATTERN } from "@/domain/discovery/public-property";
import {
  visitRequestSchema,
  visitStatusSchema,
} from "@/domain/discovery/visits";

export const enquiryStatusSchema = z.enum(["NEW", "CONTACTED", "CLOSED"]);
export type EnquiryStatus = z.infer<typeof enquiryStatusSchema>;
export const enquiryStatusLabels: Record<EnquiryStatus, string> = {
  NEW: "New",
  CONTACTED: "Contacted",
  CLOSED: "Closed",
};

const enquiryWorkspaceSchema = z.enum(["admin", "super-admin", "partner"]);
export type EnquiryWorkspace = z.infer<typeof enquiryWorkspaceSchema>;

const campaignValue = z
  .string()
  .trim()
  .max(80)
  .regex(/^[a-z0-9][a-z0-9 ._-]*$/i);
const websiteCampaignSchema = z.strictObject({
  source: campaignValue.optional(),
  medium: campaignValue.optional(),
  name: campaignValue.optional(),
});
export type WebsiteCampaign = z.infer<typeof websiteCampaignSchema>;

export function readWebsiteCampaign(
  query: Record<string, string | string[] | undefined>,
): WebsiteCampaign {
  return {
    source: campaignValue.safeParse(query.utm_source).data,
    medium: campaignValue.safeParse(query.utm_medium).data,
    name: campaignValue.safeParse(query.utm_campaign).data,
  };
}

export const propertyEnquirySchema = z.strictObject({
  slug: z.string().trim().toLowerCase().max(80).regex(PUBLIC_SLUG_PATTERN),
  key: z.uuid(),
  name: z.string().trim().min(2).max(120),
  email: emailSchema,
  message: z
    .string()
    .trim()
    .max(1000)
    .nullish()
    .transform((value) => value || null),
  campaign: websiteCampaignSchema.optional(),
  availabilityEmailOptIn: z.boolean().default(false),
  visit: visitRequestSchema.optional(),
});

export const updateEnquiryStatusSchema = z.strictObject({
  workspace: enquiryWorkspaceSchema,
  id: z.uuid(),
  expectedStatus: enquiryStatusSchema,
  status: enquiryStatusSchema,
});

export const updateVisitStatusSchema = z.strictObject({
  workspace: enquiryWorkspaceSchema,
  id: z.uuid(),
  expectedStatus: visitStatusSchema,
  status: visitStatusSchema.exclude(["REQUESTED"]),
  scheduledFor: z.iso.datetime({ offset: true }).optional(),
});
