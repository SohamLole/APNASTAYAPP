import Link from "next/link";
import { getTenantStay } from "@/server/repositories/tenant";
import {
  Detail,
  DetailGrid,
  TenantStatus,
} from "@/frontend/components/tenant/ui";

export default async function Page() {
  const stay = await getTenantStay();
  const bed = stay.bedAssignments[0]?.bed;
  const firstName = stay.tenant.user.name.trim().split(/\s+/)[0];
  return (
    <>
      <header className="tenant-welcome">
        <div className="tenant-welcome-copy">
          <h1>{firstName ? `Welcome, ${firstName}.` : "Welcome home."}</h1>
          <p>{stay.property.name}</p>
        </div>
        <div className="tenant-welcome-art" aria-hidden="true">
          <span className="tenant-welcome-glow" />
          <span className="tenant-welcome-orbit" />
          <span className="tenant-welcome-arch" />
          <span className="tenant-welcome-door" />
          <span className="tenant-welcome-sphere" />
          <span className="tenant-welcome-spark tenant-welcome-spark-top" />
          <span className="tenant-welcome-spark tenant-welcome-spark-bottom" />
        </div>
      </header>
      <section
        className="tenant-card tenant-home-bed-card"
        aria-labelledby="tenant-bed-title"
      >
        <div className="tenant-card-header">
          <h2 id="tenant-bed-title">Your bed</h2>
          <TenantStatus value={stay.lifecycle} />
        </div>
        {bed ? (
          <DetailGrid>
            <Detail label="Bed">{bed.bedCode}</Detail>
            <Detail label="Room">{bed.room.name}</Detail>
            <Detail label="Floor">{bed.room.floor.name}</Detail>
            <Detail label="Building">{bed.room.floor.building.name}</Detail>
          </DetailGrid>
        ) : (
          <p>Your property team hasn’t assigned a bed yet.</p>
        )}
        <div className="tenant-actions">
          <Link className="tenant-button subtle" href="/tenant/my-room">
            View room details
          </Link>
        </div>
      </section>
      <section
        className="tenant-home-actions"
        aria-labelledby="tenant-actions-title"
      >
        <h2 id="tenant-actions-title">Manage your stay</h2>
        <div className="tenant-home-links">
          <Link className="tenant-card" href="/tenant/payments">
            <strong>Rent &amp; payments</strong>
            <span>See what’s due, past payments and receipts</span>
          </Link>
          <Link className="tenant-card" href="/tenant/profile">
            <strong>Personal details</strong>
            <span>Your profile and agreed terms</span>
          </Link>
          <Link className="tenant-card" href="/tenant/notices">
            <strong>Stay desk</strong>
            <span>Notices, complaints and notice period</span>
          </Link>
        </div>
      </section>
    </>
  );
}
