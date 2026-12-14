import { z } from "zod";
import { updateEnquiryStatus } from "@/server/repositories/enquiries";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";
import { limitRequest } from "@/server/security/rate-limit";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    await limitRequest(request, "enquiry-status", 30);
    return privateJson(
      await updateEnquiryStatus(await readJson(request, z.unknown())),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
