import { tenantInvitationSchema } from "@/domain/auth/schemas";
import { inviteTenant } from "@/server/auth/invitations";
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
      await inviteTenant(await readJson(request, tenantInvitationSchema)),
      201,
    );
  } catch (error) {
    return errorResponse(error);
  }
}
