import { z } from "zod";
import { updateVisitStatus } from "@/server/repositories/enquiries";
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
    await limitRequest(request, "pg-visit-status", 30);
    return privateJson(
      await updateVisitStatus(await readJson(request, z.unknown())),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
