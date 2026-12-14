import { getDb } from "@/database/client";
import {
  authorizeAdmissionProperty,
  saveAdmissionSettings,
} from "@/server/services/admissions/tenant-admission";
import { admissionSettingsInput } from "@/domain/admission/schema";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    await authorizeAdmissionProperty(id, true);
    return privateJson(
      await getDb().propertyAdmissionSettings.findUnique({
        where: { propertyId: id },
      }),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    return privateJson(
      await saveAdmissionSettings(
        (await context.params).id,
        await readJson(request, admissionSettingsInput, 220000),
      ),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
