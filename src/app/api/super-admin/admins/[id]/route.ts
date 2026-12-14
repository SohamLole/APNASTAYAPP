import { adminAccountActionSchema } from "@/domain/super-admin/schemas";
import { controlPropertyAdmin } from "@/server/services/administration/super-admin";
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
      await controlPropertyAdmin(
        (await params).id,
        await readJson(request, adminAccountActionSchema),
      ),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
