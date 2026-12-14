import { PageHeader } from "@/frontend/components/admin/ui";
import { PaymentForm } from "@/frontend/components/finance/payment-form";
import {
  accountName,
  getFinanceOptions,
  getReceipt,
  type SearchParams,
} from "@/server/repositories/finance";
import { day } from "@/domain/billing/domain";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const input = await searchParams,
    q = typeof input.q === "string" ? input.q : "";
  const data = await getFinanceOptions(q);
  const payment =
    typeof input.payment === "string" ? await getReceipt(input.payment) : null;
  return (
    <>
      <PageHeader
        title={payment ? "Allocate payment" : "Record a payment"}
        description="Keep the payer, responsible account and resident distinct."
      />
      <form className="admin-toolbar" role="search">
        {payment && <input type="hidden" name="payment" value={payment.id} />}
        <label>
          Find outstanding invoice
          <input
            name="q"
            defaultValue={q}
            placeholder="Invoice number or occupant"
            maxLength={120}
          />
        </label>
        <button className="admin-button">Find invoices</button>
      </form>
      <section className="admin-panel">
        <PaymentForm
          key={`${q}:${payment?.id ?? "new"}`}
          accounts={data.accounts.map((a) => ({
            id: a.id,
            name: accountName(a),
          }))}
          today={data.today}
          payment={
            payment
              ? {
                  id: payment.id,
                  payerId: payment.payerBillingAccountId,
                  available: payment.balance!.unallocatedPaise.toString(),
                }
              : undefined
          }
          invoices={data.invoices.map((i) => ({
            id: i.id,
            number: i.invoiceNumber,
            accountId: i.billingAccount.id,
            account: accountName(i.billingAccount),
            occupant: i.tenancy?.tenant.user.name ?? "Account charge",
            period: day(i.periodStart).slice(0, 7),
            outstanding: i.balance!.outstandingPaise.toString(),
          }))}
        />
        <p className="admin-help">
          Showing up to 100 oldest outstanding invoices. Search to narrow the
          selection.
        </p>
      </section>
    </>
  );
}
