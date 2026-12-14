import { reissueInvitation } from "@/server/auth/invitations";
import {
  errorResponse,
  privateJson,
  requireSameOrigin,
} from "@/server/security/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    await reissueInvitation((await context.params).id);
    return privateJson({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
