import {
  BusinessHeader,
  Metric,
  Money,
  PerformanceTable,
  PeriodControl,
} from "@/frontend/components/super-admin/ui";
import {
  getSuperAdminFinance,
  type SearchParams,
} from "@/server/repositories/super-admin";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const data = await getSuperAdminFinance(params);
  const max = data.trends.reduce(
    (value, row) =>
      [row.rentBilled, row.revenue, row.expenses].reduce(
        (m, amount) => (amount > m ? amount : m),
        value,
      ),
    1n,
  );
  const width = (value: bigint) => `${Number((value * 1000n) / max) / 10}%`;
  return (
    <div className="sa-page">
      <BusinessHeader
        eyebrow="Ledger-backed analysis"
        title="Business Finance"
        description="APNASTAY-owned property revenue, collections, expenses, liabilities, and operating results. Partner-property finance is excluded."
      />
      <PeriodControl params={params} />
      <section className="sa-metric-grid primary">
        <Metric
          label="Property revenue"
          value={<Money value={data.totals.operatingIncome} />}
          detail="Rent cash + other operating income"
          tone="blue"
        />
        <Metric
          label="Rent billed"
          value={<Money value={data.totals.rentBilled} />}
          detail={`${data.totals.collectionRate ?? "No billed rent"} collected`}
        />
        <Metric
          label="Outstanding rent"
          value={<Money value={data.totals.outstandingRent} />}
          tone={data.totals.outstandingRent > 0n ? "danger" : undefined}
        />
        <Metric
          label="Net operating result"
          value={<Money value={data.totals.netOperatingResult} />}
          detail="Operating income less paid expenses"
          tone="orange"
        />
      </section>
      <section className="sa-metric-grid finance">
        <Metric
          label="Rent collected"
          value={<Money value={data.totals.rentCollected} />}
          detail={`${data.totals.collectionRate ?? "Unavailable"} collection rate`}
        />
        <Metric
          label="Other operating income"
          value={<Money value={data.totals.otherIncome} />}
        />
        <Metric
          label="Operating expenses"
          value={<Money value={data.totals.expenses} />}
          detail={`${data.totals.expenseRatio ?? "Unavailable"} expense ratio`}
        />
        <Metric
          label="Salary expense"
          value={<Money value={data.totals.salaryExpense} />}
        />
        <Metric
          label="Bills / payables"
          value={<Money value={data.totals.billsPayable} />}
          detail={`${data.totals.overdueBills} overdue bills`}
        />
        <Metric
          label="Unallocated payments"
          value={<Money value={data.totals.unallocatedPayments} />}
        />
        <Metric
          label="Security deposits held"
          value={<Money value={data.totals.securityDepositsHeld} />}
          detail="Liability · excluded from revenue"
        />
      </section>
      <section className="sa-panel wide">
        <div className="sa-section-heading">
          <div>
            <p className="eyebrow">Time series</p>
            <h2>Revenue, billing & expense trend</h2>
          </div>
          <span>Exact figures below each month</span>
        </div>
        <div className="sa-chart" aria-label="Monthly financial trend">
          {data.trends.map((row) => (
            <article key={row.month.toISOString()}>
              <div className="sa-chart-label">
                <strong>
                  {new Intl.DateTimeFormat("en-IN", {
                    month: "short",
                    year: "numeric",
                    timeZone: "UTC",
                  }).format(row.month)}
                </strong>
                <span>
                  Net <Money value={row.revenue - row.expenses} />
                </span>
              </div>
              <div className="sa-bars">
                <span
                  className="billed"
                  style={{ width: width(row.rentBilled) }}
                  title="Rent billed"
                />
                <span
                  className="revenue"
                  style={{ width: width(row.revenue) }}
                  title="Operating revenue"
                />
                <span
                  className="expense"
                  style={{ width: width(row.expenses) }}
                  title="Expenses"
                />
              </div>
              <dl>
                <div>
                  <dt>Rent billed</dt>
                  <dd>
                    <Money value={row.rentBilled} />
                  </dd>
                </div>
                <div>
                  <dt>Rent collected</dt>
                  <dd>
                    <Money value={row.rentCollected} />
                  </dd>
                </div>
                <div>
                  <dt>Revenue</dt>
                  <dd>
                    <Money value={row.revenue} />
                  </dd>
                </div>
                <div>
                  <dt>Expenses</dt>
                  <dd>
                    <Money value={row.expenses} />
                  </dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
        <div className="sa-chart-legend">
          <span className="billed">Rent billed</span>
          <span className="revenue">Operating revenue</span>
          <span className="expense">Expenses</span>
        </div>
      </section>
      <section className="sa-panel wide">
        <div className="sa-section-heading">
          <div>
            <p className="eyebrow">Owned portfolio</p>
            <h2>Property financial comparison</h2>
          </div>
          <span>{data.period.label}</span>
        </div>
        <PerformanceTable rows={data.properties} />
      </section>
      <section className="sa-panel">
        <h2>Return on investment</h2>
        <p className="sa-empty">
          <strong>ROI unavailable.</strong> Investment basis is not configured,
          so APNASTAY does not infer a value or display a misleading 0%.
        </p>
      </section>
    </div>
  );
}
