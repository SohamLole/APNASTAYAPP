import { runDevelopmentIdentityMock } from "@/server/identity/development";
import {
  errorResponse,
  privateJson,
  requireSameOrigin,
} from "@/server/security/http";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    return privateJson(await runDevelopmentIdentityMock(), 201);
  } catch (error) {
    return errorResponse(error);
  }
}
