import { memberInviteSchema } from "@/domain/partner/schemas";
import { invitePartnerMember } from "@/server/services/partners/partner-operations";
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
      await invitePartnerMember(await readJson(request, memberInviteSchema)),
      201,
    );
  } catch (error) {
    return errorResponse(error);
  }
}
