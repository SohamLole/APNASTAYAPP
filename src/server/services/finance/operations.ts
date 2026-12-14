import "server-only";
import { financeSchema } from "@/domain/billing/schemas";
import { consumeLimit } from "@/server/security/rate-limit";
import { requirePropertyAdmin } from "@/server/authorization/guards";
import { adminTransaction } from "../administration/property-transaction";
import { financeContext } from "./core";
import { executeFinance } from "./posting";
export async function runFinanceOperation(input: unknown) {
  const scope = await requirePropertyAdmin();
  const data = financeSchema.parse(input);
  await consumeLimit("admin-finance", scope.userId, 300, 3600);
  return adminTransaction(
    scope,
    async (tx, propertyId) =>
      executeFinance(
        tx,
        await financeContext(tx, propertyId, scope.userId),
        data,
      ),
    "This change conflicts with financial history. Refresh the record and check its balance, period and previous payments.",
  );
}
