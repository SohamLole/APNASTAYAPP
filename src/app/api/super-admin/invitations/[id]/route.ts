import { invitationActionSchema } from "@/domain/super-admin/schemas";
import { cancelAdminInvitation } from "@/server/services/administration/super-admin";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    return privateJson(
      await cancelAdminInvitation(
        (await params).id,
        await readJson(request, invitationActionSchema),
      ),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
