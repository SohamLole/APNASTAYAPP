import Link from "next/link";
import {
  BusinessHeader,
  BusinessDate,
  Metric,
  Money,
} from "@/frontend/components/super-admin/ui";
import { getObservationDashboard } from "@/server/repositories/super-admin";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const data = await getObservationDashboard((await params).id);
  const p = data.performance;
  return (
    <div className="sa-page observation">
      <div className="sa-observation-banner">
        <div>
          <strong>Viewing APNASTAY {data.property.name}</strong>
          <span>Read-only observation</span>
        </div>
        <Link href={`/super-admin/properties/${data.property.id}`}>
          Exit property view
        </Link>
      </div>
      <BusinessHeader
        eyebrow="Property Admin dashboard observation"
        title="Operational picture"
        description="Authoritative property information without impersonation, session switching, or mutation access."
      />
      {p && (
        <section className="sa-metric-grid primary">
          <Metric
            label="Occupancy"
            value={p.occupancyPercent ?? "Unavailable"}
            detail={`${p.occupiedBeds}/${p.operationalBeds} operational beds`}
            tone="blue"
          />
          <Metric label="Active tenants" value={p.activeTenants} />
          <Metric
            label="Rent collected"
            value={<Money value={p.rentCollected} />}
            detail={`${p.collectionRate ?? "No billed rent"} collection`}
          />
          <Metric
            label="Open issues"
            value={p.openMaintenance + p.openComplaints}
            detail={`${p.urgentMaintenance + p.highPriorityComplaints} priority`}
            tone={p.urgentMaintenance ? "danger" : undefined}
          />
        </section>
      )}
      <div className="sa-two-column">
        <section className="sa-panel">
          <div className="sa-section-heading">
            <h2>Next 7 days</h2>
            <span>{data.today}</span>
          </div>
          <h3>Arrivals</h3>
          {data.arrivals.map((item) => (
            <article className="sa-list-row" key={item.id}>
              <div>
                <strong>{item.tenancy.tenant.user.name}</strong>
                <small>{item.roomType.name}</small>
              </div>
              <span>
                <BusinessDate value={item.plannedCheckIn} />
              </span>
            </article>
          ))}
          {!data.arrivals.length && (
            <p className="sa-empty">No scheduled arrivals.</p>
          )}
          <h3>Departures</h3>
          {data.departures.map((item) => (
            <article className="sa-list-row" key={item.id}>
              <div>
                <strong>{item.tenant.user.name}</strong>
                <small>
                  {item.bedAssignments[0]
                    ? `Room ${item.bedAssignments[0].bed.room.name}`
                    : "No active bed"}
                </small>
              </div>
              <span>
                <BusinessDate value={item.expectedCheckoutDate} />
              </span>
            </article>
          ))}
          {!data.departures.length && (
            <p className="sa-empty">No scheduled departures.</p>
          )}
        </section>
        <section className="sa-panel">
          <h2>Operations snapshot</h2>
          <dl className="sa-definition-grid">
            <div>
              <dt>Pending bookings</dt>
              <dd>{data.pendingBookings}</dd>
            </div>
            <div>
              <dt>Active invitations</dt>
              <dd>{data.invitations}</dd>
            </div>
            <div>
              <dt>Open maintenance</dt>
              <dd>{p?.openMaintenance ?? 0}</dd>
            </div>
            <div>
              <dt>Open complaints</dt>
              <dd>{p?.openComplaints ?? 0}</dd>
            </div>
            <div>
              <dt>Overdue bills</dt>
              <dd>{p?.overdueBills ?? 0}</dd>
            </div>
            <div>
              <dt>Unallocated</dt>
              <dd>{p ? <Money value={p.unallocatedPayments} /> : "—"}</dd>
            </div>
          </dl>
          <p className="sa-note">
            Observation mode intentionally exposes no create, edit, assign,
            check-in, finance-posting, or operational-transition controls.
          </p>
        </section>
      </div>
    </div>
  );
}
