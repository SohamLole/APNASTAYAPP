import { planRequestSchema } from "@/domain/partner/schemas";
import {
  requestPlan,
  cancelFutureRenewal,
} from "@/server/services/partners/subscriptions";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";
import { z } from "zod";
const envelope = z.discriminatedUnion("action", [
  z.object({ action: z.literal("select"), planId: z.uuid() }).strict(),
  z.object({ action: z.literal("cancel-renewal") }).strict(),
]);
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const data = await readJson(request, envelope);
    return privateJson(
      data.action === "select"
        ? await requestPlan(planRequestSchema.parse({ planId: data.planId }))
        : await cancelFutureRenewal(),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
