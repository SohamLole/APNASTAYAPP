import { z } from "zod";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";
import { limitRequest } from "@/server/security/rate-limit";
import { submitPropertyEnquiry } from "@/server/agents/lead-intake";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    await limitRequest(request, "property-enquiry", 5);
    return privateJson(
      await submitPropertyEnquiry(await readJson(request, z.unknown())),
      201,
    );
  } catch (error) {
    return errorResponse(error);
  }
}
