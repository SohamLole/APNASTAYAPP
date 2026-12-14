import { financeSchema } from "@/domain/billing/schemas";
import { runFinanceOperation } from "@/server/services/finance/operations";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    return privateJson(
      await runFinanceOperation(await readJson(request, financeSchema)),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
