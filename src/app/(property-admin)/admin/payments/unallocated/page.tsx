import Link from "next/link";
import { PageHeader, Day, Empty } from "@/frontend/components/admin/ui";
import { FinancePagination } from "@/frontend/components/finance/ui";
import {
  getUnallocated,
  accountName,
  type SearchParams,
} from "@/server/repositories/finance";
import { formatPaise } from "@/shared/money";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const input = await searchParams,
    data = await getUnallocated(input);
  return (
    <>
      <PageHeader
        title="Unallocated payments"
        description="Available account credit across all payment dates. Allocate it to eligible obligations."
      />
      <section className="admin-panel">
        {data.payments.length ? (
          <table className="finance-table">
            <thead>
              <tr>
                {["Receipt / payer", "Received", "Available", "Reconcile"].map(
                  (h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {data.payments.map((p) => (
                <tr key={p.id}>
                  <td data-label="Receipt / payer">
                    <Link href={`/admin/payments/receipts/${p.id}`}>
                      {p.receiptNumber}
                    </Link>
                    <small>{accountName(p.payer)}</small>
                  </td>
                  <td data-label="Received">
                    <Day value={p.paymentDate} />
                  </td>
                  <td data-label="Available">
                    {formatPaise(p.balance!.unallocatedPaise)}
                  </td>
                  <td data-label="Reconcile">
                    <Link href={`/admin/payments/record?payment=${p.id}`}>
                      Allocate credit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty title="All received payments are reconciled">
            Any future unallocated payment will appear here.
          </Empty>
        )}
        <FinancePagination
          input={input}
          page={data.page}
          count={data.count}
          path="/admin/payments/unallocated"
        />
      </section>
    </>
  );
}
