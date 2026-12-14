import { z } from "zod";
import { createOwnedProperty } from "@/server/services/administration/super-admin";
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
      await createOwnedProperty(
        await readJson(request, z.unknown(), 512 * 1024),
      ),
      201,
    );
  } catch (error) {
    return errorResponse(error);
  }
}
