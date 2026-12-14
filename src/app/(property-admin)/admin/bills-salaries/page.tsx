import Link from "next/link";
import { PageHeader, Day, Empty, Status } from "@/frontend/components/admin/ui";
import {
  FinanceForm,
  FinancePagination,
  PeriodFilter,
  reasonField,
  methodField,
  referenceField,
} from "@/frontend/components/finance/ui";
import { getPayables, type SearchParams } from "@/server/repositories/finance";
import { formatPaise } from "@/shared/money";
import { day } from "@/domain/billing/domain";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const input = await searchParams,
    data = await getPayables(input);
  const payFields = [
    {
      name: "date",
      label: "Payment date",
      type: "date" as const,
      value: data.today,
      required: true,
    },
    methodField,
    referenceField,
  ];
  return (
    <>
      <PageHeader
        title="Bills & salaries"
        description="Track what the property owes, then record each outflow once."
        action={{
          href: "/admin/bills-salaries/new",
          label: "Add bill or salary",
        }}
      />
      <PeriodFilter period={data.period} error={data.periodError} />
      <div className="finance-actions">
        <Link
          href="/admin/bills-salaries?attention=overdue"
          className="admin-button"
        >
          All overdue bills
        </Link>
        <Link
          href="/admin/bills-salaries?attention=upcoming"
          className="admin-button"
        >
          Due in 7 days
        </Link>
      </div>
      <section className="admin-panel">
        <h2>
          {input.attention === "overdue"
            ? "Overdue bills"
            : input.attention === "upcoming"
              ? "Bills due in 7 days"
              : "Bills due in period"}
        </h2>
        {data.bills.length ? (
          <table className="finance-table">
            <thead>
              <tr>
                {["Vendor / bill", "Due", "Payable", "Status / action"].map(
                  (h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {data.bills.map((b) => {
                const paid = b.expenses.find((e) => !e.reversedAt),
                  status = b.voidedAt
                    ? "VOID"
                    : paid
                      ? "PAID"
                      : day(b.dueDate) < data.today
                        ? "OVERDUE"
                        : "DUE";
                return (
                  <tr key={b.id}>
                    <td data-label="Vendor / bill">
                      <span>{b.vendor}</span>
                      <small>
                        {b.category.name} · {b.description}
                      </small>
                      <small>{b.reference}</small>
                      <Link href={`/admin/documents?billId=${b.id}`}>
                        Bill attachments
                      </Link>
                    </td>
                    <td data-label="Due">
                      <Day value={b.dueDate} />
                    </td>
                    <td data-label="Payable">{formatPaise(b.amountPaise)}</td>
                    <td data-label="Status / action">
                      <div>
                        <Status value={status} />
                        {paid && (
                          <small>
                            Paid <Day value={paid.date} />
                          </small>
                        )}
                        {!paid && !b.voidedAt && (
                          <>
                            <details className="finance-disclosure">
                              <summary>Pay bill</summary>
                              <FinanceForm
                                fixed={{ action: "bill.pay", id: b.id }}
                                fields={payFields}
                                submit="Record bill payment"
                              />
                            </details>
                            <details className="finance-disclosure">
                              <summary>Void bill</summary>
                              <FinanceForm
                                fixed={{ action: "bill.void", id: b.id }}
                                fields={[reasonField]}
                                submit="Void bill"
                              />
                            </details>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <Empty title="No bills due">
            Add an unpaid utility or vendor bill to track its due date.
          </Empty>
        )}
        <FinancePagination
          input={input}
          page={data.page}
          count={data.billCount}
          path="/admin/bills-salaries"
        />
      </section>
      <section className="admin-panel">
        <h2>Salary obligations</h2>
        <p className="admin-help">
          Salary details are private to your assigned property. Each staff payee
          has one obligation per month.
        </p>
        {data.salaries.length ? (
          <table className="finance-table">
            <thead>
              <tr>
                {[
                  "Staff / period",
                  "Gross",
                  "Deductions",
                  "Net payable",
                  "Due / status",
                ].map((h) => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.salaries.map((s) => {
                const paid = s.expenses.find((e) => !e.reversedAt);
                return (
                  <tr key={s.id}>
                    <td data-label="Staff / period">
                      <span>{s.staff.name}</span>
                      <Link href={`/admin/documents?salaryId=${s.id}`}>
                        Salary proof
                      </Link>
                      <small>
                        {s.staff.roleLabel} · {day(s.periodStart).slice(0, 7)}
                      </small>
                    </td>
                    <td data-label="Gross">{formatPaise(s.grossPaise)}</td>
                    <td data-label="Deductions">
                      <span>{formatPaise(s.deductionsPaise)}</span>
                      <small>{s.reason}</small>
                    </td>
                    <td data-label="Net payable">{formatPaise(s.netPaise)}</td>
                    <td data-label="Due / status">
                      <div>
                        <Day value={s.dueDate} />
                        <Status
                          value={
                            s.voidedAt
                              ? "VOID"
                              : paid
                                ? "PAID"
                                : day(s.dueDate) < data.today
                                  ? "OVERDUE"
                                  : "DUE"
                          }
                        />
                        {!paid && !s.voidedAt && (
                          <>
                            <details className="finance-disclosure">
                              <summary>Pay salary</summary>
                              <FinanceForm
                                fixed={{ action: "salary.pay", id: s.id }}
                                fields={payFields}
                                submit="Record salary payment"
                              />
                            </details>
                            <details className="finance-disclosure">
                              <summary>Void salary</summary>
                              <FinanceForm
                                fixed={{ action: "salary.void", id: s.id }}
                                fields={[reasonField]}
                                submit="Void salary"
                              />
                            </details>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <Empty title="No salary obligations">
            Add a named staff payee and their monthly salary obligation.
          </Empty>
        )}
        <FinancePagination
          input={input}
          page={data.page}
          count={data.salaryCount}
          path="/admin/bills-salaries"
        />
      </section>
    </>
  );
}
