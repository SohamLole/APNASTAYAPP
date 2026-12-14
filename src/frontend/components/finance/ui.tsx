import Link from "next/link";
import {
  MutationForm,
  type Field,
} from "@/frontend/components/admin/mutation-form";
import { Day } from "@/frontend/components/admin/ui";
import { formatPaise } from "@/shared/money";
import { periods, shiftDays, type Period } from "@/domain/billing/domain";
import type {
  getFinancialSummary,
  SearchParams,
} from "@/server/repositories/finance";
export const moneyField: Field = {
  name: "amount",
  label: "Amount (INR rupees)",
  required: true,
  pattern: "[0-9]{1,9}(\\.[0-9]{1,2})?",
  hint: "For example, 12500.50. Up to two decimal places.",
};
export const reasonField: Field = {
  name: "reason",
  label: "Reason",
  required: true,
  hint: "Explain the correction. Financial history is retained.",
};
export const methodField: Field = {
  name: "method",
  label: "Payment method",
  type: "select",
  required: true,
  options: [
    { value: "CASH", label: "Cash" },
    { value: "BANK_TRANSFER", label: "Bank transfer" },
    { value: "UPI_MANUAL", label: "UPI · manually recorded" },
    { value: "CHEQUE", label: "Cheque" },
    { value: "OTHER", label: "Other" },
  ],
};
export const referenceField: Field = {
  name: "reference",
  label: "Payment reference (optional)",
  hint: "Use the transfer or receipt reference; omit bank account numbers.",
};
export function FinanceForm(
  props: Omit<
    React.ComponentProps<typeof MutationForm>,
    "endpoint" | "idempotent"
  >,
) {
  return <MutationForm {...props} endpoint="/api/admin/finance" idempotent />;
}
export function PeriodFilter({
  period,
  error,
  children,
}: {
  period: Period;
  error?: string | null;
  children?: React.ReactNode;
}) {
  return (
    <>
      <form className="admin-toolbar finance-period" role="search">
        <label>
          Financial period
          <select name="period" defaultValue={period.key}>
            {Object.entries(periods).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          Custom from
          <input type="date" name="from" defaultValue={period.start} />
        </label>
        <label>
          Custom to (inclusive)
          <input
            type="date"
            name="to"
            defaultValue={shiftDays(period.end, -1)}
          />
        </label>
        {children}
        <button className="admin-button" type="submit">
          Apply filters
        </button>
      </form>
      {error && (
        <p role="alert" className="finance-notice">
          {error}
        </p>
      )}
    </>
  );
}
export function FinanceSummary({
  data,
  compact = false,
}: {
  data: Awaited<ReturnType<typeof getFinancialSummary>>;
  compact?: boolean;
}) {
  return (
    <section
      className="admin-panel finance-summary"
      aria-label="Financial summary"
    >
      <header className="section-heading">
        <div>
          <p className="admin-eyebrow">RENT COLLECTION</p>
          <h2>{data.period.label}</h2>
          <small>
            <Day value={data.period.start} /> –{" "}
            <Day value={shiftDays(data.period.end, -1)} />
          </small>
        </div>
        <Link href="/admin/payments">Open rent &amp; payments →</Link>
      </header>
      <dl className="finance-metrics">
        <div>
          <dt>Rent billed</dt>
          <dd data-testid="finance-billed">{formatPaise(data.billed)}</dd>
        </div>
        <div>
          <dt>Rent collected</dt>
          <dd data-testid="finance-collected">{formatPaise(data.collected)}</dd>
        </div>
        <div className="finance-primary">
          <dt>Outstanding rent</dt>
          <dd data-testid="finance-outstanding">
            {formatPaise(data.outstanding)}
          </dd>
        </div>
        <div>
          <dt>Collection rate</dt>
          <dd>{data.collectionRate ?? "No rent billed"}</dd>
        </div>
      </dl>
      <p className="admin-help">
        Rent billed in this period, with payments and credits applied as of
        today. Credits: {formatPaise(data.credits)}. Deposits are separate.
      </p>
      {!compact && (
        <>
          <dl className="finance-secondary">
            <div>
              <dt>Rent receipts dated in period</dt>
              <dd>{formatPaise(data.rentCash)}</dd>
            </div>
            <div>
              <dt>Other income</dt>
              <dd>{formatPaise(data.otherIncome)}</dd>
            </div>
            <div>
              <dt>Operating expenses paid</dt>
              <dd>{formatPaise(data.expenses)}</dd>
            </div>
            <div>
              <dt>Net Operating Result</dt>
              <dd>{formatPaise(data.netOperatingResult)}</dd>
            </div>
            <div>
              <dt>Expense ratio</dt>
              <dd>{data.expenseRatio ?? "No operating income"}</dd>
            </div>
          </dl>
          <p className="admin-help">
            Operating result uses allocated rent and other receipts dated in
            this period, plus deposit deductions, less paid expenses. ROI
            unavailable — investment basis not configured.
          </p>
        </>
      )}
      <div className="finance-attention">
        {data.overdue > 0n && (
          <Link href="/admin/payments?status=OVERDUE">
            {formatPaise(data.overdue)} overdue rent in period
          </Link>
        )}
        {data.unallocated > 0n && (
          <Link href="/admin/payments/unallocated">
            {formatPaise(data.unallocated)} unallocated across all dates
          </Link>
        )}
        {data.billsOverdue > 0n && (
          <Link href="/admin/bills-salaries?attention=overdue">
            {String(data.billsOverdue)} overdue bills
          </Link>
        )}
        {data.billsDue > 0n && (
          <Link href="/admin/bills-salaries?attention=upcoming">
            {String(data.billsDue)} bills due in 7 days
          </Link>
        )}
      </div>
    </section>
  );
}
export function FinancePagination({
  input,
  page,
  count,
  path,
}: {
  input: SearchParams;
  page: number;
  count: number;
  path: string;
}) {
  const href = (next: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(input))
      if (typeof value === "string") params.set(key, value);
    params.set("page", String(next));
    return `${path}?${params}`;
  };
  return (
    <nav className="admin-pagination" aria-label="Finance pagination">
      <span>
        {count} records · Page {page}
      </span>
      <div className="admin-actions">
        {page > 1 && <Link href={href(page - 1)}>Previous</Link>}
        {page * 30 < count && <Link href={href(page + 1)}>Next</Link>}
      </div>
    </nav>
  );
}
