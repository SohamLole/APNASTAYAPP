import Link from "next/link";
import { requirePortal } from "@/server/authorization/guards";
import { getAdminDashboard } from "@/server/repositories/admin";
import { PageHeader, Day, Status } from "@/frontend/components/admin/ui";
import { OccupancySummary } from "@/frontend/components/admin/occupancy-summary";
import { dayValue } from "@/domain/admin/domain";
import {
  getFinancialSummary,
  type SearchParams,
} from "@/server/repositories/finance";
import { FinanceSummary, PeriodFilter } from "@/frontend/components/finance/ui";
import { getWorkflowSummary } from "@/server/repositories/workflows";
import { operationPaths, operationNames } from "@/domain/operations/domain";
import { timeLabel } from "@/domain/operations/time";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requirePortal("admin");
  const params = await searchParams;
  const [data, finance, work] = await Promise.all([
    getAdminDashboard(),
    getFinancialSummary(params),
    getWorkflowSummary(),
  ]);
  const events = [
    ...work.scheduled.map((r) => ({
      id: r.id,
      date: new Intl.DateTimeFormat("en-CA", {
        timeZone: work.timeZone,
      }).format(r.maintenance!.scheduledAt!),
      name: r.title,
      type: "Maintenance",
      state: r.status,
      detail: timeLabel(r.maintenance!.scheduledAt!, work.timeZone),
      href: `/admin/maintenance/${r.id}`,
    })),
    ...data.arrivals.map((a) => ({
      id: a.id,
      date: dayValue(a.plannedCheckIn)!,
      name: a.tenancy.tenant.user.name,
      type: "Check-in",
      state: a.status,
      detail: a.bed
        ? `Room ${a.bed.room.name} · Bed ${a.bed.bedCode}`
        : "Bed assignment needed",
      href: "/admin/bookings",
    })),
    ...data.departures.map((t) => ({
      id: t.id,
      date: dayValue(t.expectedCheckoutDate)!,
      name: t.tenant.user.name,
      type: "Checkout",
      state: t.lifecycle,
      detail: t.bedAssignments[0]
        ? `Room ${t.bedAssignments[0].bed.room.name} · Bed ${t.bedAssignments[0].bed.bedCode}`
        : "Open stay",
      href: `/admin/tenants/${t.tenant.id}`,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      <PageHeader
        title="Property overview"
        description="Occupancy, rent and the tasks that need attention."
        action={{ href: "/admin/tenants/invite", label: "Invite tenant" }}
      />
      <OccupancySummary summary={data.summary} />
      <section className="admin-panel">
        <h2>Needs attention</h2>
        <div className="attention-links">
          <Link href="/admin/maintenance?priority=URGENT">
            <strong>{work.urgent}</strong>
            <span>Urgent maintenance</span>
          </Link>
          {work.counts.map((c) => (
            <Link key={c.kind} href={`/admin/${operationPaths[c.kind]}`}>
              <strong>{c._count}</strong>
              <span>Open {operationNames[c.kind].toLowerCase()}</span>
            </Link>
          ))}
          <Link href="/admin/maintenance">
            <strong>{work.overdue}</strong>
            <span>Unresolved visits past their scheduled time</span>
          </Link>
        </div>
      </section>
      <PeriodFilter period={finance.period} error={finance.periodError} />
      <FinanceSummary data={finance} compact />
      <div className="admin-dashboard-grid">
        <section className="admin-panel agenda">
          <header className="section-heading">
            <div>
              <p className="admin-eyebrow">THE DAY AHEAD</p>
              <h2>Today</h2>
            </div>
            <span>
              <Day value={data.today} />
            </span>
          </header>
          {events.filter((e) => e.date === data.today).length ? (
            events
              .filter((e) => e.date === data.today)
              .map((e) => (
                <Link className="agenda-row" href={e.href} key={e.id}>
                  <span className="agenda-type">{e.type}</span>
                  <span>
                    <strong>{e.name}</strong>
                    <small>{e.detail}</small>
                  </span>
                  <Status value={e.state} />
                  <span aria-hidden="true">↗</span>
                </Link>
              ))
          ) : (
            <div className="calm-state">
              <span aria-hidden="true">✓</span>
              <h3>Nothing scheduled for today.</h3>
              <p>Upcoming arrivals and departures will appear here.</p>
            </div>
          )}
          <div className="attention-links">
            <Link href="/admin/tenants?status=pending">
              <strong>{data.invitations}</strong>
              <span>Invitations awaiting completion</span>
              <span aria-hidden="true">→</span>
            </Link>
            <Link href="/admin/bookings?status=PENDING">
              <strong>{data.pending}</strong>
              <span>Bookings to review</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </section>
        <aside className="admin-panel quick-actions">
          <p className="admin-eyebrow">AT YOUR FINGERTIPS</p>
          <h2>Keep things moving</h2>
          <Link href="/admin/occupancy">
            <span>01</span>
            <div>
              <strong>View occupancy</strong>
              <small>Find a bed. Inspect a stay.</small>
            </div>
            ↗
          </Link>
          <Link href="/admin/bookings/new">
            <span>02</span>
            <div>
              <strong>Create booking</strong>
              <small>Plan the next arrival.</small>
            </div>
            ↗
          </Link>
          <Link href="/admin/occupancy/manage?level=room">
            <span>03</span>
            <div>
              <strong>Add room</strong>
              <small>Keep inventory up to date.</small>
            </div>
            ↗
          </Link>
        </aside>
      </div>
      <section className="admin-panel">
        <header className="section-heading">
          <h2>Coming up</h2>
          <span>Next 7 days</span>
        </header>
        {events.filter((e) => e.date > data.today).length ? (
          events
            .filter((e) => e.date > data.today)
            .map((e) => (
              <Link className="agenda-row" href={e.href} key={e.id}>
                <span className="agenda-type">
                  <Day value={e.date} />
                </span>
                <span>
                  <strong>{e.name}</strong>
                  <small>
                    {e.type} · {e.detail}
                  </small>
                </span>
                <Status value={e.state} />
                <span aria-hidden="true">↗</span>
              </Link>
            ))
        ) : (
          <p className="admin-help">
            No arrivals or departures scheduled in the next 7 days.
          </p>
        )}
      </section>
    </>
  );
}
