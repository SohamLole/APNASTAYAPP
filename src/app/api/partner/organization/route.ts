import { organizationSchema } from "@/domain/partner/schemas";
import {
  createPartnerOrganization,
  updatePartnerOrganization,
} from "@/server/services/partners/partner-operations";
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
      await createPartnerOrganization(
        await readJson(request, organizationSchema),
      ),
      201,
    );
  } catch (error) {
    return errorResponse(error);
  }
}
export async function PATCH(request: Request) {
  try {
    requireSameOrigin(request);
    return privateJson(
      await updatePartnerOrganization(
        await readJson(request, organizationSchema),
      ),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
