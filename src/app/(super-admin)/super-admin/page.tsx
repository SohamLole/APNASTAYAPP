import Link from "next/link";
import {
  BusinessHeader,
  Metric,
  Money,
  PerformanceTable,
  PeriodControl,
  Status,
} from "@/frontend/components/super-admin/ui";
import {
  getSuperAdminDashboard,
  type SearchParams,
} from "@/server/repositories/super-admin";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const data = await getSuperAdminDashboard(params);
  const identity = Object.fromEntries(
    data.identityCounts.map((row) => [row.status, row._count]),
  );
  return (
    <div className="sa-page">
      <BusinessHeader
        eyebrow="APNASTAY business"
        title="Business performance"
        description="Occupancy, rent collections and costs across APNASTAY properties."
      />
      <PeriodControl params={params} />
      {data.periodError && <p className="sa-alert">{data.periodError}</p>}
      <section className="sa-metric-grid primary" aria-label="Business summary">
        <Metric
          label="APNASTAY properties"
          value={data.totals.properties}
          detail={`${data.totals.operationalBeds} operational beds`}
          tone="orange"
        />
        <Metric
          label="Occupancy"
          value={data.totals.occupancyRate ?? "Unavailable"}
          detail={`${data.totals.occupiedBeds} occupied beds`}
          tone="blue"
        />
        <Metric
          label="Active tenants"
          value={data.totals.activeTenants}
          detail={`${data.totals.upcomingCheckIns} check-ins · ${data.totals.upcomingCheckOuts} check-outs`}
        />
        <Metric
          label="Net operating result"
          value={<Money value={data.totals.netOperatingResult} />}
          detail={`${data.period.label} · deposits excluded`}
        />
      </section>
      <section
        className="sa-metric-grid finance"
        aria-label="Financial performance"
      >
        <Metric
          label="Rent billed"
          value={<Money value={data.totals.rentBilled} />}
        />
        <Metric
          label="Rent collected"
          value={<Money value={data.totals.rentCollected} />}
          detail={`${data.totals.collectionRate ?? "No billed rent"} collection`}
        />
        <Metric
          label="Outstanding rent"
          value={<Money value={data.totals.outstandingRent} />}
          tone={data.totals.outstandingRent > 0n ? "danger" : undefined}
        />
        <Metric
          label="Operating expenses"
          value={<Money value={data.totals.expenses} />}
        />
        <Metric
          label="Deposits held"
          value={<Money value={data.totals.securityDepositsHeld} />}
          detail="Liability · not revenue"
        />
      </section>
      <div className="sa-split">
        <section className="sa-panel">
          <div className="sa-section-heading">
            <div>
              <p className="eyebrow">Priority queue</p>
              <h2>Needs attention</h2>
            </div>
            <span>{data.attention.length} properties</span>
          </div>
          <div className="sa-attention-list">
            {data.attention.map((row) => (
              <article key={row.id}>
                <div>
                  <Link href={`/super-admin/properties/${row.id}`}>
                    {row.name}
                  </Link>
                  <p>
                    {row.urgentMaintenance} urgent maintenance ·{" "}
                    {row.highPriorityComplaints} priority complaints ·{" "}
                    {row.overdueBills} overdue bills
                  </p>
                </div>
                <div>
                  <strong>
                    <Money value={row.outstandingRent} />
                  </strong>
                  <small>outstanding rent</small>
                </div>
              </article>
            ))}
            {!data.attention.length && (
              <p className="sa-empty">
                No current attention signals in authoritative records.
              </p>
            )}
          </div>
        </section>
        <section className="sa-panel">
          <div className="sa-section-heading">
            <div>
              <p className="eyebrow">Identity workflow</p>
              <h2>Verification status</h2>
            </div>
            <Link href="/super-admin/tenants">View tenants</Link>
          </div>
          <dl className="sa-definition-grid">
            <div>
              <dt>Pending</dt>
              <dd>{(identity.PENDING ?? 0) + (identity.IN_PROGRESS ?? 0)}</dd>
            </div>
            <div>
              <dt>Verified</dt>
              <dd>
                {(identity.VERIFIED ?? 0) + (identity.MANUALLY_REVIEWED ?? 0)}
              </dd>
            </div>
            <div>
              <dt>Requires review</dt>
              <dd>
                <Status
                  tone={(identity.REQUIRES_REVIEW ?? 0) ? "warn" : "neutral"}
                >
                  {identity.REQUIRES_REVIEW ?? 0}
                </Status>
              </dd>
            </div>
            <div>
              <dt>Failed</dt>
              <dd>{identity.FAILED ?? 0}</dd>
            </div>
          </dl>
          <p className="sa-note">
            Statuses only. No identity documents or raw provider data are
            exposed here.
          </p>
        </section>
      </div>
      <section className="sa-panel wide">
        <div className="sa-section-heading">
          <div>
            <p className="eyebrow">Owned portfolio</p>
            <h2>Property comparison</h2>
          </div>
          <Link href="/super-admin/properties">All properties</Link>
        </div>
        <PerformanceTable rows={data.properties} compact />
      </section>
    </div>
  );
}
