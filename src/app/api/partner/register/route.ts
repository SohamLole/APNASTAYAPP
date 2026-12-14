import { partnerRegistrationSchema } from "@/domain/partner/schemas";
import { registerPartner } from "@/server/services/partners/partner-operations";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";
import { limitRequest } from "@/server/security/rate-limit";
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    await limitRequest(request, "partner-register", 5);
    return privateJson(
      await registerPartner(await readJson(request, partnerRegistrationSchema)),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
