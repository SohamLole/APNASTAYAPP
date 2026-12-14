import { subscriptionAdminSchema } from "@/domain/partner/schemas";
import { controlSubscription } from "@/server/services/partners/subscriptions";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    return privateJson(
      await controlSubscription(
        (await context.params).id,
        await readJson(request, subscriptionAdminSchema),
      ),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
