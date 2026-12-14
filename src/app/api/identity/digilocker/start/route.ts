import { startDigiLockerVerification } from "@/server/identity/digilocker";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";
import { z } from "zod";

const schema = z.object({ consent: z.literal(true) }).strict();

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const input = await readJson(request, schema);
    return privateJson(await startDigiLockerVerification(input.consent), 201);
  } catch (error) {
    return errorResponse(error);
  }
}
