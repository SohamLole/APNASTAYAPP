import Link from "next/link";
import { formatPaise } from "@/shared/money";
import { formatBusinessDate, formatTimestamp } from "@/shared/dates";
import { label } from "@/domain/admin/domain";
import type {
  PropertyPerformance,
  SearchParams,
} from "@/server/repositories/super-admin";

export { formatPaise, label };

export function BusinessHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: { href: string; label: string };
}) {
  return (
    <header className="sa-page-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action && (
        <Link className="sa-button primary" href={action.href}>
          {action.label}
        </Link>
      )}
    </header>
  );
}

export function PeriodControl({ params }: { params: SearchParams }) {
  const value = typeof params.period === "string" ? params.period : "month";
  return (
    <form className="sa-period" method="get">
      <label>
        <span>Financial period</span>
        <select name="period" defaultValue={value}>
          <option value="month">This month</option>
          <option value="last">Last month</option>
          <option value="three">Last 3 months</option>
          <option value="six">Last 6 months</option>
          <option value="year">This year</option>
          <option value="custom">Custom range</option>
        </select>
      </label>
      <label>
        <span>From</span>
        <input
          type="date"
          name="from"
          defaultValue={typeof params.from === "string" ? params.from : ""}
        />
      </label>
      <label>
        <span>To</span>
        <input
          type="date"
          name="to"
          defaultValue={typeof params.to === "string" ? params.to : ""}
        />
      </label>
      <button className="sa-button" type="submit">
        Apply
      </button>
    </form>
  );
}

export function Metric({
  label: name,
  value,
  detail,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  detail?: React.ReactNode;
  tone?: "orange" | "blue" | "danger";
}) {
  return (
    <article className={`sa-metric ${tone ? `tone-${tone}` : ""}`}>
      <p>{name}</p>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </article>
  );
}

export function Status({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone?: "good" | "warn" | "bad" | "neutral";
}) {
  return <span className={`sa-status ${tone ?? "neutral"}`}>{children}</span>;
}

export function Money({ value }: { value: bigint }) {
  return (
    <span className={value < 0n ? "sa-negative" : undefined}>
      {formatPaise(value)}
    </span>
  );
}

export function BusinessDate({ value }: { value: Date | null | undefined }) {
  return (
    <>{value ? formatBusinessDate(value.toISOString().slice(0, 10)) : "—"}</>
  );
}

export function TimeStamp({ value }: { value: Date }) {
  return <>{formatTimestamp(value)}</>;
}

export function PerformanceTable({
  rows,
  compact = false,
}: {
  rows: PropertyPerformance[];
  compact?: boolean;
}) {
  return (
    <div className="sa-table-wrap">
      <table className={`sa-table ${compact ? "compact" : ""}`}>
        <thead>
          <tr>
            <th>Property</th>
            <th>Admin(s)</th>
            <th>Occupancy</th>
            <th>Tenants</th>
            <th>Rent billed</th>
            <th>Collected</th>
            <th>Outstanding</th>
            <th>Expenses</th>
            <th>Net result</th>
            <th>Open issues</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td data-label="Property">
                <Link
                  className="sa-primary-link"
                  href={`/super-admin/properties/${row.id}`}
                >
                  {row.name}
                </Link>
                <small>{row.code}</small>
              </td>
              <td data-label="Admin(s)">
                {row.admins.length ? row.admins.join(", ") : "Unassigned"}
              </td>
              <td data-label="Occupancy">
                <strong>{row.occupancyPercent ?? "Unavailable"}</strong>
                <small>
                  {row.occupiedBeds} occupied · {row.vacantBeds} vacant
                </small>
              </td>
              <td data-label="Tenants">{row.activeTenants}</td>
              <td data-label="Rent billed">
                <Money value={row.rentBilled} />
              </td>
              <td data-label="Collected">
                <Money value={row.rentCollected} />
              </td>
              <td data-label="Outstanding">
                <Money value={row.outstandingRent} />
              </td>
              <td data-label="Expenses">
                <Money value={row.expenses} />
              </td>
              <td data-label="Net result">
                <Money value={row.netOperatingResult} />
              </td>
              <td data-label="Open issues">
                {row.openMaintenance + row.openComplaints}
                <small>
                  {row.urgentMaintenance + row.highPriorityComplaints} priority
                </small>
              </td>
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={10} className="sa-empty">
                No properties match these filters.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({
  page,
  count,
  pageSize,
  href,
}: {
  page: number;
  count: number;
  pageSize: number;
  href: (page: number) => string;
}) {
  const pages = Math.max(1, Math.ceil(count / pageSize));
  if (pages <= 1) return null;
  return (
    <nav className="sa-pagination" aria-label="Pagination">
      {page > 1 ? (
        <Link href={href(page - 1)}>Previous</Link>
      ) : (
        <span>Previous</span>
      )}
      <p>
        Page {page} of {pages}
      </p>
      {page < pages ? (
        <Link href={href(page + 1)}>Next</Link>
      ) : (
        <span>Next</span>
      )}
    </nav>
  );
}

export function QueryLink(
  params: URLSearchParams,
  updates: Record<string, string>,
) {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(updates)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  return `?${next.toString()}`;
}
