import { z } from "zod";
import { createPartnerProperty } from "@/server/services/partners/partner-operations";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    // The service validates and converts rupee strings to paise exactly once.
    return privateJson(
      await createPartnerProperty(
        await readJson(request, z.unknown(), 512 * 1024),
      ),
      201,
    );
  } catch (error) {
    return errorResponse(error);
  }
}
