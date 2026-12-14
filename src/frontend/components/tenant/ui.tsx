import Link from "next/link";
import { formatBusinessDate, formatTimestamp } from "@/shared/dates";
import { dayValue, label } from "@/domain/admin/domain";

export function TenantPageHeader({
  eyebrow = "YOUR STAY",
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  action?: { href: string; label: string };
}) {
  return (
    <header className="tenant-page-header">
      <div>
        <p className="tenant-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action && (
        <Link className="tenant-button primary" href={action.href}>
          {action.label}
        </Link>
      )}
    </header>
  );
}

export function TenantStatus({ value }: { value: string }) {
  return (
    <span className={`tenant-status status-${value.toLowerCase()}`}>
      <span aria-hidden="true" />
      {label(value)}
    </span>
  );
}

export function TenantDay({
  value,
}: {
  value: Date | string | null | undefined;
}) {
  const date = typeof value === "string" ? value : dayValue(value ?? null);
  return <>{date ? formatBusinessDate(date) : "Not set"}</>;
}

export function TenantTime({ value }: { value: Date }) {
  return <>{formatTimestamp(value)}</>;
}

export function EmptyState({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="tenant-empty">
      <div aria-hidden="true">✓</div>
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}

export function DetailGrid({ children }: { children: React.ReactNode }) {
  return <dl className="tenant-detail-grid">{children}</dl>;
}
export function Detail({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
