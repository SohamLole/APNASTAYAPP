import { PageHeader, Day, Empty, Status } from "@/frontend/components/admin/ui";
import {
  FinanceForm,
  FinancePagination,
  PeriodFilter,
  reasonField,
} from "@/frontend/components/finance/ui";
import { getExpenses, type SearchParams } from "@/server/repositories/finance";
import { formatPaise, sumPaise } from "@/shared/money";
import Link from "next/link";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const input = await searchParams,
    data = await getExpenses(input);
  return (
    <>
      <PageHeader
        title="Expenses"
        description="Actual property outflows, with clear categories and correction history."
        action={{ href: "/admin/expenses/new", label: "Add expense" }}
      />
      <PeriodFilter period={data.period} error={data.periodError}>
        <label>
          Search expenses
          <input
            name="q"
            defaultValue={data.q}
            placeholder="Payee, description or reference"
          />
        </label>
        <label>
          Category
          <select name="category" defaultValue={data.category}>
            <option value="">All categories</option>
            {data.categories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </PeriodFilter>
      <section className="admin-panel">
        <header className="section-heading">
          <h2>Paid expenses</h2>
          <strong>
            {formatPaise(
              sumPaise(data.breakdown.map((b) => b._sum.amountPaise ?? 0n)),
            )}
          </strong>
        </header>
        <dl className="finance-secondary">
          {data.breakdown.map((b) => (
            <div key={b.categoryCode}>
              <dt>
                {data.categories.find((c) => c.code === b.categoryCode)?.name ??
                  b.categoryCode}
              </dt>
              <dd>{formatPaise(b._sum.amountPaise ?? 0n)}</dd>
            </div>
          ))}
        </dl>
        {data.expenses.length ? (
          <table className="finance-table">
            <thead>
              <tr>
                {[
                  "Date / payee",
                  "Description",
                  "Category",
                  "Amount",
                  "State / correction",
                ].map((h) => (
                  <th scope="col" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.expenses.map((e) => (
                <tr key={e.id}>
                  <td data-label="Date / payee">
                    <span>
                      <Day value={e.date} />
                    </span>
                    <small>{e.payee}</small>
                  </td>
                  <td data-label="Description">
                    <span>{e.description}</span>
                    <small>{e.reference}</small>
                    <Link href={`/admin/documents?expenseId=${e.id}`}>
                      Receipt attachments
                    </Link>
                  </td>
                  <td data-label="Category">{e.category.name}</td>
                  <td data-label="Amount" className="amount">
                    {formatPaise(e.amountPaise)}
                  </td>
                  <td data-label="State">
                    <div>
                      <Status value={e.reversedAt ? "REVERSED" : "PAID"} />
                      {e.reversedAt ? (
                        <small>{e.reversalReason}</small>
                      ) : (
                        <details className="finance-disclosure">
                          <summary>Correct outflow</summary>
                          <p>
                            Reverse this entry, then add the corrected outflow.
                            A linked bill or salary will become due again.
                          </p>
                          <FinanceForm
                            fixed={{ action: "expense.reverse", id: e.id }}
                            fields={[reasonField]}
                            submit="Reverse expense"
                          />
                        </details>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty title="No expenses recorded">
            Add money actually spent. Unpaid utility bills belong in Bills &amp;
            Salaries.
          </Empty>
        )}
        <FinancePagination
          input={input}
          page={data.page}
          count={data.count}
          path="/admin/expenses"
        />
      </section>
    </>
  );
}
