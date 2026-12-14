import { adminInvitationSchema } from "@/domain/auth/schemas";
import { invitePropertyAdmin } from "@/server/auth/invitations";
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
      await invitePropertyAdmin(await readJson(request, adminInvitationSchema)),
      201,
    );
  } catch (error) {
    return errorResponse(error);
  }
}
