import { propertyUpdateSchema } from "@/domain/super-admin/schemas";
import { updateOwnedProperty } from "@/server/services/administration/super-admin";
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
      await updateOwnedProperty(
        (await params).id,
        await readJson(request, propertyUpdateSchema),
      ),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
