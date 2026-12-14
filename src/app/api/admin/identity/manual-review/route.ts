import { z } from "zod";
import { completeManualIdentityReview } from "@/server/identity/manual";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";

const schema = z
  .object({
    documentId: z.uuid(),
    decision: z.enum(["APPROVE", "REJECT"]),
    reason: z
      .enum(["DOCUMENT_UNREADABLE", "DETAILS_MISMATCH", "UNSUPPORTED_DOCUMENT"])
      .optional(),
  })
  .strict();

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    return privateJson(
      await completeManualIdentityReview(await readJson(request, schema)),
      201,
    );
  } catch (error) {
    return errorResponse(error);
  }
}
