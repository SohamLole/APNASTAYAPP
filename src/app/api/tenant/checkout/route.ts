import { z } from "zod";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";
import { startRentCheckout } from "@/server/services/finance/rent-checkout";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const { invoiceId } = await readJson(
      request,
      z.object({ invoiceId: z.uuid() }).strict(),
    );
    return privateJson({ url: await startRentCheckout(invoiceId) });
  } catch (error) {
    return errorResponse(error);
  }
}
