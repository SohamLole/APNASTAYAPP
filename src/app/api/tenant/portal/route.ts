import { runTenantAction } from "@/server/services/tenants/portal";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";
import { tenantActionSchema } from "@/domain/tenants/portal";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    return privateJson(
      await runTenantAction(await readJson(request, tenantActionSchema)),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
