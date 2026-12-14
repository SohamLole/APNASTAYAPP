import { partnerSettingsSchema } from "@/domain/partner/schemas";
import { updatePartnerSettings } from "@/server/services/partners/partner-operations";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    return privateJson(
      await updatePartnerSettings(
        await readJson(request, partnerSettingsSchema),
      ),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
