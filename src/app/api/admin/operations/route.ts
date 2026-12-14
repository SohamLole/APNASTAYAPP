import { operationSchema } from "@/server/services/administration/admin-operation-schema";
import { runAdminOperation } from "@/server/services/administration/property-operations";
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
      await runAdminOperation(await readJson(request, operationSchema)),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
