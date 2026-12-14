import { operationsSchema } from "@/domain/operations/schemas";
import { runOperations } from "@/server/services/properties/workflows";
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
      await runOperations(await readJson(request, operationsSchema)),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
