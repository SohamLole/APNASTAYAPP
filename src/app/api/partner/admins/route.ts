import { partnerAdminInviteSchema } from "@/domain/partner/schemas";
import { invitePartnerPropertyAdmin } from "@/server/services/partners/partner-operations";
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
      await invitePartnerPropertyAdmin(
        await readJson(request, partnerAdminInviteSchema),
      ),
      201,
    );
  } catch (error) {
    return errorResponse(error);
  }
}
