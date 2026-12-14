import Link from "next/link";
import {
  BusinessDate,
  BusinessHeader,
  Money,
  Status,
  label,
} from "@/frontend/components/super-admin/ui";
import { getSuperAdminTenant } from "@/server/repositories/super-admin";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const tenant = await getSuperAdminTenant((await params).id);
  return (
    <div className="sa-page narrow">
      <BusinessHeader
        eyebrow="Tenant summary"
        title={tenant.user.name}
        description="Business and operational status across APNASTAY-owned stays. Identity documents and provider payloads are not included."
      />
      <section className="sa-panel">
        <div className="sa-section-heading">
          <h2>Account & identity</h2>
          <Status tone={tenant.user.status === "ENABLED" ? "good" : "warn"}>
            {label(tenant.user.status)}
          </Status>
        </div>
        <dl className="sa-details">
          <div>
            <dt>Email</dt>
            <dd>{tenant.user.email}</dd>
          </div>
          <div>
            <dt>Onboarding</dt>
            <dd>
              {tenant.user.emailVerified
                ? "Email activated"
                : "Email activation pending"}
            </dd>
          </div>
          <div>
            <dt>Latest identity status</dt>
            <dd>
              {tenant.identityVerifications[0]
                ? label(tenant.identityVerifications[0].status)
                : "Not started"}
            </dd>
          </div>
        </dl>
        <div className="sa-status-history">
          {tenant.identityVerifications.map((item) => (
            <article key={item.id}>
              <Status
                tone={
                  item.status === "VERIFIED" ||
                  item.status === "MANUALLY_REVIEWED"
                    ? "good"
                    : item.status === "REQUIRES_REVIEW"
                      ? "warn"
                      : item.status === "FAILED"
                        ? "bad"
                        : "neutral"
                }
              >
                {label(item.status)}
              </Status>
              <span>
                {label(item.method)} · assurance {label(item.assurance)}
              </span>
            </article>
          ))}
        </div>
      </section>
      {tenant.tenancies.map((stay) => {
        const outstanding = stay.invoices
          .filter((invoice) => invoice.type !== "SECURITY_DEPOSIT")
          .reduce(
            (sum, invoice) => sum + (invoice.balance?.outstandingPaise ?? 0n),
            0n,
          );
        const openOperations = stay.operationalRequests.filter(
          (item) =>
            ![
              "CLOSED",
              "CANCELLED",
              "REJECTED",
              "COMPLETED",
              "RESOLVED",
            ].includes(item.status),
        );
        const bed = stay.bedAssignments.find((item) => !item.endsOn)?.bed;
        return (
          <section className="sa-panel" key={stay.id}>
            <div className="sa-section-heading">
              <div>
                <h2>{stay.property.name}</h2>
                <Link href={`/super-admin/properties/${stay.property.id}`}>
                  Property overview
                </Link>
              </div>
              <Status>{label(stay.lifecycle)}</Status>
            </div>
            <dl className="sa-definition-grid">
              <div>
                <dt>Check-in</dt>
                <dd>
                  <BusinessDate
                    value={stay.actualCheckInDate ?? stay.expectedCheckIn}
                  />
                </dd>
              </div>
              <div>
                <dt>Expected checkout</dt>
                <dd>
                  <BusinessDate value={stay.expectedCheckoutDate} />
                </dd>
              </div>
              <div>
                <dt>Room / bed</dt>
                <dd>
                  {bed
                    ? `${bed.room.floor.building.name} / ${bed.room.name} / ${bed.bedCode}`
                    : "Unassigned"}
                </dd>
              </div>
              <div>
                <dt>Booking</dt>
                <dd>
                  {stay.booking
                    ? `${label(stay.booking.status)} · ${stay.booking.roomType.name}`
                    : "No booking"}
                </dd>
              </div>
              <div>
                <dt>Outstanding responsibility</dt>
                <dd>
                  <Money value={outstanding} />
                </dd>
              </div>
              <div>
                <dt>Open operational requests</dt>
                <dd>{openOperations.length}</dd>
              </div>
            </dl>
            {stay.leavingNotices[0] && (
              <p className="sa-alert">
                Leaving notice: {label(stay.leavingNotices[0].status)} ·
                expected{" "}
                <BusinessDate
                  value={stay.leavingNotices[0].expectedCheckoutDate}
                />
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
