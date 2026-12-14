import Link from "next/link";
import { PageHeader, Day, Empty, Status } from "@/frontend/components/admin/ui";
import {
  FinanceForm,
  FinancePagination,
  FinanceSummary,
  PeriodFilter,
} from "@/frontend/components/finance/ui";
import {
  accountName,
  getFinanceRegister,
  getFinancialSummary,
  type SearchParams,
} from "@/server/repositories/finance";
import { formatPaise } from "@/shared/money";
import { day, shiftDays } from "@/domain/billing/domain";
import { label } from "@/domain/admin/domain";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const input = await searchParams;
  const [data, summary] = await Promise.all([
    getFinanceRegister(input),
    getFinancialSummary(input),
  ]);
  return (
    <>
      <PageHeader
        title="Rent & payments"
        description="See what is billed, what has arrived and what still needs attention."
        action={{ href: "/admin/payments/record", label: "Record payment" }}
      />
      <PeriodFilter period={data.period} error={data.periodError}>
        <label>
          Search invoices or receipts
          <input
            name="q"
            type="search"
            defaultValue={data.q}
            placeholder="Name, company, room or reference"
            maxLength={120}
          />
        </label>
        <label>
          Invoice status
          <select name="status" defaultValue={data.status}>
            {[
              "all",
              "PAID",
              "PARTIALLY_PAID",
              "outstanding",
              "OVERDUE",
              "DRAFT",
              "VOID",
            ].map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Responsible account
          <select name="payer" defaultValue={data.payer}>
            <option value="all">All accounts</option>
            <option value="TENANT">Tenant</option>
            <option value="CORPORATE">Corporate</option>
          </select>
        </label>
      </PeriodFilter>
      <FinanceSummary data={summary} />
      <div className="finance-actions">
        <Link className="admin-button" href="/admin/payments/setup">
          Rent agreements & generation
        </Link>
        <Link className="admin-button" href="/admin/payments/charges">
          Create a charge
        </Link>
        <Link className="admin-button" href="/admin/payments/unallocated">
          Reconcile unallocated payments
        </Link>
      </div>
      <section className="admin-panel">
        <header className="section-heading">
          <h2>Invoices & obligations</h2>
          <span>{data.count} invoices</span>
        </header>
        {data.invoices.length ? (
          <table className="finance-table">
            <thead>
              <tr>
                {[
                  "Invoice / occupant",
                  "Responsible account",
                  "Period",
                  "Billed",
                  "Settled",
                  "Outstanding",
                  "Due / status",
                ].map((h) => (
                  <th scope="col" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.invoices.map((i) => (
                <tr key={i.id}>
                  <td data-label="Invoice">
                    <Link href={`/admin/payments/invoices/${i.id}`}>
                      {i.invoiceNumber}
                    </Link>
                    <small>
                      {label(i.type)} ·{" "}
                      {i.tenancy?.tenant.user.name ?? "Account charge"}
                    </small>
                    {i.tenancy?.bedAssignments[0] && (
                      <small>
                        Room {i.tenancy.bedAssignments[0].bed.room.name} · Bed{" "}
                        {i.tenancy.bedAssignments[0].bed.bedCode}
                      </small>
                    )}
                  </td>
                  <td data-label="Responsible">
                    <span>{accountName(i.billingAccount)}</span>
                    <small>
                      {i.tenancy?.payerType === "SPLIT"
                        ? "Split responsibility"
                        : i.billingAccount.corporateAccountId
                          ? "Company pays"
                          : "Tenant pays"}
                    </small>
                  </td>
                  <td data-label="Period">
                    <span>
                      <Day value={i.periodStart} /> –{" "}
                      <Day value={shiftDays(day(i.periodEnd), -1)} />
                    </span>
                  </td>
                  <td data-label="Billed" className="amount">
                    {formatPaise(i.totalPaise)}
                  </td>
                  <td data-label="Settled" className="amount">
                    <span>{formatPaise(i.balance!.paidPaise)}</span>
                    {i.balance!.creditPaise > 0n && (
                      <small>
                        Credit {formatPaise(i.balance!.creditPaise)}
                      </small>
                    )}
                  </td>
                  <td data-label="Outstanding" className="amount">
                    {formatPaise(i.balance!.outstandingPaise)}
                  </td>
                  <td data-label="Due / status">
                    <span>
                      <Day value={i.dueDate} />
                    </span>
                    <Status value={i.balance!.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty title="No rent invoices yet">
            Generate rent from configured agreements, or adjust your filters to
            find an existing obligation.
          </Empty>
        )}
        <FinancePagination
          input={input}
          page={data.page}
          count={data.count}
          path="/admin/payments"
        />
      </section>
      <section className="admin-panel">
        <header className="section-heading">
          <h2>Payments received</h2>
          <span>Payment ledger</span>
        </header>
        <p className="admin-help">
          Includes payments recorded by staff and any confirmed online payments.
        </p>
        {data.payments.length ? (
          <table className="finance-table">
            <thead>
              <tr>
                {[
                  "Receipt / payer",
                  "Received",
                  "Amount",
                  "Unallocated",
                  "Method / status",
                ].map((h) => (
                  <th scope="col" key={h}>
                    {h}
                  </th>
                ))}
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
                  <td className="amount" data-label="Amount">
                    {formatPaise(p.amountPaise)}
                  </td>
                  <td className="amount" data-label="Unallocated">
                    {formatPaise(p.balance!.unallocatedPaise)}
                  </td>
                  <td data-label="Method / status">
                    <span>{label(p.method)}</span>
                    <Status value={p.state} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty title="No payments recorded in this period">
            Record a received payment, then allocate it to one or more invoices.
          </Empty>
        )}
        <FinancePagination
          input={input}
          page={data.page}
          count={data.paymentCount}
          path="/admin/payments"
        />
      </section>
      <details className="finance-disclosure">
        <summary>Generate rent for a month</summary>
        <FinanceForm
          fixed={{ action: "rent.generate" }}
          fields={[
            {
              name: "month",
              label: "Rent month",
              type: "month",
              required: true,
              value: data.today.slice(0, 7),
            },
          ]}
          submit="Generate rent"
        />
      </details>
    </>
  );
}
