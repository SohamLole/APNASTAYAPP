import Link from "next/link";
import { formatBusinessDate } from "@/shared/dates";
import { dayValue, label } from "@/domain/admin/domain";

export function Status({ value }: { value: string }) {
  return (
    <span className={`admin-status status-${value.toLowerCase()}`}>
      <span aria-hidden="true" className="status-dot" />
      {label(value)}
    </span>
  );
}
export function Day({ value }: { value: Date | string | null }) {
  const day = typeof value === "string" ? value : dayValue(value);
  return <>{day ? formatBusinessDate(day) : "Not scheduled"}</>;
}
export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: { href: string; label: string };
}) {
  return (
    <header className="admin-page-header">
      <div>
        <p className="admin-eyebrow">PROPERTY OPERATIONS</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action && (
        <Link className="admin-button primary" href={action.href}>
          {action.label}
          <span aria-hidden="true"> ↗</span>
        </Link>
      )}
    </header>
  );
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="admin-empty">
      <span aria-hidden="true">—</span>
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}
export function Pagination({
  count,
  page,
  q,
  status,
  path,
}: {
  count: number;
  page: number;
  q: string;
  status: string;
  path: string;
}) {
  const href = (page: number) =>
    `${path}?${new URLSearchParams({ q, status, page: String(page) })}`;
  return (
    <nav className="admin-pagination" aria-label="Pagination">
      <span>
        {count} records · Page {page} of {Math.max(1, Math.ceil(count / 30))}
      </span>
      <div className="admin-actions">
        {page > 1 && <Link href={href(page - 1)}>Previous</Link>}
        {page * 30 < count && <Link href={href(page + 1)}>Next</Link>}
      </div>
    </nav>
  );
}
export function SearchFilter({
  q,
  status,
  options,
  placeholder = "Name, email, phone, room or bed",
}: {
  q: string;
  status: string;
  options: { value: string; label: string }[];
  placeholder?: string;
}) {
  return (
    <form className="admin-toolbar" role="search">
      <label className="admin-search">
        Search
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder={placeholder}
          maxLength={120}
        />
      </label>
      <label>
        Stay status
        <select name="status" defaultValue={status}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <button className="admin-button" type="submit">
        Apply filters
      </button>
    </form>
  );
}
