import { z } from "zod";
import {
  partnerPropertySchema,
  listingSchema,
  amenitySchema,
  ruleSchema,
  mediaSchema,
  listingActionSchema,
} from "@/domain/partner/schemas";
import {
  updatePartnerProperty,
  setListingBedAvailability,
  updatePartnerRoomPricing,
  addPartnerLayoutUnit,
  savePartnerListing,
  setPartnerListingStatus,
  upsertPartnerOffering,
  savePartnerAmenities,
  addPartnerRule,
  removePartnerRule,
  addPartnerMedia,
  removePartnerMedia,
} from "@/server/services/partners/partner-operations";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";
const envelope = z.object({ action: z.string() }).passthrough();
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    const { id } = await context.params;
    const { action, ...input } = await readJson(request, envelope);
    if (action === "property")
      return privateJson(
        await updatePartnerProperty(id, partnerPropertySchema.parse(input)),
      );
    // Monetary inputs must reach the service as rupee strings, not parsed paise.
    if (action === "room-pricing")
      return privateJson(await updatePartnerRoomPricing(id, input));
    if (action === "listing-availability")
      return privateJson(await setListingBedAvailability(id, input));
    if (action === "layout-unit")
      return privateJson(await addPartnerLayoutUnit(id, input), 201);
    if (action === "listing")
      return privateJson(
        await savePartnerListing(id, listingSchema.parse(input)),
      );
    if (action === "offering")
      return privateJson(await upsertPartnerOffering(id, input));
    if (action === "amenities")
      return privateJson(
        await savePartnerAmenities(id, amenitySchema.parse(input)),
      );
    if (action === "rule")
      return privateJson(await addPartnerRule(id, ruleSchema.parse(input)));
    if (action === "media")
      return privateJson(await addPartnerMedia(id, mediaSchema.parse(input)));
    if (action === "remove-rule")
      return privateJson(
        await removePartnerRule(
          id,
          z.object({ ruleId: z.uuid() }).strict().parse(input).ruleId,
        ),
      );
    if (action === "remove-media")
      return privateJson(
        await removePartnerMedia(
          id,
          z.object({ mediaId: z.uuid() }).strict().parse(input).mediaId,
        ),
      );
    const publish = listingActionSchema.parse({ action });
    return privateJson(await setPartnerListingStatus(id, publish.action));
  } catch (error) {
    return errorResponse(error);
  }
}
