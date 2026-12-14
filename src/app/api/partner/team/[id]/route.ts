import {
  removePartnerMember,
  reissuePartnerMember,
} from "@/server/services/partners/partner-operations";
import {
  errorResponse,
  privateJson,
  requireSameOrigin,
} from "@/server/security/http";
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    return privateJson(await removePartnerMember((await context.params).id));
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    return privateJson(await reissuePartnerMember((await context.params).id));
  } catch (error) {
    return errorResponse(error);
  }
}
