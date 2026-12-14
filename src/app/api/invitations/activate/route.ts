import { activationSchema } from "@/domain/auth/schemas";
import { activateInvitation } from "@/server/auth/invitations";
import { limitRequest } from "@/server/security/rate-limit";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    await limitRequest(request, "activate", 10);
    await activateInvitation(await readJson(request, activationSchema, 32768));
    return privateJson({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
