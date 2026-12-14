import Link from "next/link";
import { AdmissionSettings } from "@/frontend/components/admission/settings";
import Image from "next/image";
import { MediaUploadForm } from "@/frontend/components/partner/forms";
import {
  BusinessHeader,
  BusinessDate,
  Metric,
  Money,
  PeriodControl,
  Status,
  label,
} from "@/frontend/components/super-admin/ui";
import {
  getSuperAdminProperty,
  type SearchParams,
} from "@/server/repositories/super-admin";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const data = await getSuperAdminProperty((await params).id, query);
  const p = data.performance;
  const listing = data.property.publicListing;
  const listingPublished = listing?.listingStatus === "PUBLISHED";
  const listingVisible = listingPublished && data.property.status === "ACTIVE";
  return (
    <div className="sa-page">
      <BusinessHeader
        eyebrow="APNASTAY property"
        title={data.property.name}
        description={`${data.property.code} · ${[data.property.locality, data.property.city].filter(Boolean).join(", ") || "Location not configured"}`}
        action={{
          href: `/super-admin/properties/${data.property.id}/edit`,
          label: "Edit configuration",
        }}
      />
      <div className="sa-context-actions">
        <Status tone={data.property.status === "ACTIVE" ? "good" : "warn"}>
          {label(data.property.status)}
        </Status>
        <Link
          className="sa-button primary"
          href={`/super-admin/properties/${data.property.id}/dashboard`}
        >
          View dashboard · read only
        </Link>
      </div>
      <PeriodControl params={query} />
      <AdmissionSettings propertyId={data.property.id} />
      {p && (
        <section className="sa-metric-grid primary">
          <Metric
            label="Occupancy"
            value={p.occupancyPercent ?? "Unavailable"}
            detail={`${p.occupiedBeds} occupied · ${p.vacantBeds} vacant`}
            tone="blue"
          />
          <Metric
            label="Active tenants"
            value={p.activeTenants}
            detail={`${p.upcomingCheckIns} arriving · ${p.upcomingCheckOuts} leaving`}
          />
          <Metric
            label="Outstanding rent"
            value={<Money value={p.outstandingRent} />}
            tone={p.outstandingRent > 0n ? "danger" : undefined}
          />
          <Metric
            label="Net operating result"
            value={<Money value={p.netOperatingResult} />}
            detail={data.period.label}
          />
        </section>
      )}
      <div className="sa-tabs" aria-label="Property sections">
        <a href="#overview">Overview</a>
        <a href="#occupancy">Occupancy</a>
        <a href="#admins">Admins</a>
        <a href="#tenants">Tenants</a>
        <a href="#finance">Finance</a>
        <a href="#operations">Operations</a>
        <a href="#bookings">Bookings</a>
      </div>
      <div className="sa-two-column">
        <section className="sa-panel" id="overview">
          <div className="sa-section-heading">
            <h2>Property overview</h2>
            <Status tone={listingVisible ? "good" : "neutral"}>
              {!listing
                ? "No public listing"
                : listingPublished && !listingVisible
                  ? "Listing hidden while property is inactive"
                  : `Listing ${label(listing.listingStatus)}`}
            </Status>
          </div>
          <dl className="sa-details">
            {listingVisible && (
              <div>
                <dt>Public listing</dt>
                <dd>
                  <Link href={`/pg/${listing.slug}`}>View PG listing</Link>
                </dd>
              </div>
            )}
            <div>
              <dt>Address</dt>
              <dd>
                {[
                  data.property.addressLine1,
                  data.property.addressLine2,
                  data.property.locality,
                  data.property.city,
                  data.property.state,
                  data.property.postalCode,
                ]
                  .filter(Boolean)
                  .join(", ") || "Not configured"}
              </dd>
            </div>
            <div>
              <dt>Finance timezone</dt>
              <dd>
                {data.property.financeSettings?.timeZone ?? "Not configured"}
              </dd>
            </div>
            <div>
              <dt>Rent policy</dt>
              <dd>
                {data.property.financeSettings
                  ? `${label(data.property.financeSettings.proration)} · due day ${data.property.financeSettings.dueDay}`
                  : "Not configured"}
              </dd>
            </div>
            <div>
              <dt>Location link</dt>
              <dd>
                {data.property.locationUrl ? (
                  <a
                    href={data.property.locationUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open directions
                  </a>
                ) : (
                  "Not configured"
                )}
              </dd>
            </div>
            <div>
              <dt>Amenities</dt>
              <dd>
                {data.property.amenities
                  .map(({ amenity }) => amenity.name)
                  .join(", ") || "None selected"}
              </dd>
            </div>
          </dl>
        </section>
        <section className="sa-panel" id="photos">
          <div className="sa-section-heading">
            <h2>Property photos</h2>
            <span>{data.property.media.length} images</span>
          </div>
          {data.property.media.length > 0 && (
            <div className="partner-media-grid">
              {data.property.media.map((media) => (
                <article key={media.id}>
                  <Image
                    src={media.storageKey}
                    alt={media.altText}
                    width={320}
                    height={240}
                  />
                  <strong>{media.altText}</strong>
                  <small>
                    {label(media.category)}
                    {media.isCover ? " · Cover" : ""}
                  </small>
                </article>
              ))}
            </div>
          )}
          <MediaUploadForm
            propertyId={data.property.id}
            endpoint={`/api/super-admin/properties/${data.property.id}/media`}
          />
        </section>
        <section className="sa-panel" id="occupancy">
          <div className="sa-section-heading">
            <h2>Buildings, rooms & beds</h2>
            <span>{p?.beds ?? 0} beds</span>
          </div>
          <div className="sa-building-list">
            {data.property.buildings.map((building) => {
              const rooms = building.floors.reduce(
                (sum, floor) => sum + floor.rooms.length,
                0,
              );
              const beds = building.floors.reduce(
                (sum, floor) =>
                  sum +
                  floor.rooms.reduce(
                    (count, room) => count + room.beds.length,
                    0,
                  ),
                0,
              );
              return (
                <article key={building.id}>
                  <strong>{building.name}</strong>
                  <span>
                    {building.floors.length} floors · {rooms} rooms · {beds}{" "}
                    beds
                  </span>
                </article>
              );
            })}
            {!data.property.buildings.length && (
              <p className="sa-empty">Inventory has not been configured.</p>
            )}
          </div>
        </section>
        <section className="sa-panel" id="admins">
          <div className="sa-section-heading">
            <h2>Property Admins</h2>
            <Link href={`/super-admin/admins/new?property=${data.property.id}`}>
              Invite admin
            </Link>
          </div>
          {data.property.admins.map((assignment) => (
            <article className="sa-list-row" key={assignment.id}>
              <div>
                <Link href={`/super-admin/admins/${assignment.user.id}`}>
                  {assignment.user.name}
                </Link>
                <small>{assignment.user.email}</small>
              </div>
              <Status
                tone={assignment.user.status === "ENABLED" ? "good" : "warn"}
              >
                {label(assignment.user.status)}
              </Status>
            </article>
          ))}
          {!data.property.admins.length && (
            <p className="sa-empty">No Property Admin assigned.</p>
          )}
        </section>
        <section className="sa-panel" id="tenants">
          <div className="sa-section-heading">
            <h2>Current tenants</h2>
            <Link href={`/super-admin/tenants?property=${data.property.id}`}>
              All tenants
            </Link>
          </div>
          {data.tenants.map((stay) => (
            <article className="sa-list-row" key={stay.id}>
              <div>
                <Link href={`/super-admin/tenants/${stay.tenant.id}`}>
                  {stay.tenant.user.name}
                </Link>
                <small>
                  {stay.bedAssignments[0]
                    ? `Room ${stay.bedAssignments[0].bed.room.name} · ${stay.bedAssignments[0].bed.bedCode}`
                    : "Bed not assigned"}
                </small>
              </div>
              <Status>{label(stay.lifecycle)}</Status>
            </article>
          ))}
          {!data.tenants.length && (
            <p className="sa-empty">No current tenant records.</p>
          )}
        </section>
        <section className="sa-panel" id="finance">
          <div className="sa-section-heading">
            <h2>Finance</h2>
            <Link href={`/super-admin/finance?property=${data.property.id}`}>
              Business finance
            </Link>
          </div>
          {p && (
            <dl className="sa-definition-grid">
              <div>
                <dt>Rent billed</dt>
                <dd>
                  <Money value={p.rentBilled} />
                </dd>
              </div>
              <div>
                <dt>Collected</dt>
                <dd>
                  <Money value={p.rentCollected} />
                </dd>
              </div>
              <div>
                <dt>Other income</dt>
                <dd>
                  <Money value={p.otherIncome} />
                </dd>
              </div>
              <div>
                <dt>Expenses</dt>
                <dd>
                  <Money value={p.expenses} />
                </dd>
              </div>
              <div>
                <dt>Deposits held</dt>
                <dd>
                  <Money value={p.securityDepositsHeld} />
                </dd>
              </div>
              <div>
                <dt>Unallocated payments</dt>
                <dd>
                  <Money value={p.unallocatedPayments} />
                </dd>
              </div>
            </dl>
          )}
          <p className="sa-note">
            Security deposits are shown separately and excluded from operating
            income.
          </p>
        </section>
        <section className="sa-panel" id="operations">
          <div className="sa-section-heading">
            <h2>Open operations</h2>
            <span>{data.operations.length} recent</span>
          </div>
          {data.operations.map((item) => (
            <article className="sa-list-row" key={item.id}>
              <div>
                <strong>{item.title}</strong>
                <small>
                  {label(item.kind)} · {label(item.status)}
                </small>
              </div>
              <Status
                tone={
                  item.priority === "URGENT"
                    ? "bad"
                    : item.priority === "HIGH"
                      ? "warn"
                      : "neutral"
                }
              >
                {label(item.priority)}
              </Status>
            </article>
          ))}
          {!data.operations.length && (
            <p className="sa-empty">No open operational issues.</p>
          )}
        </section>
        <section className="sa-panel" id="bookings">
          <div className="sa-section-heading">
            <h2>Recent bookings</h2>
            <span>{data.bookings.length} shown</span>
          </div>
          {data.bookings.map((booking) => (
            <article className="sa-list-row" key={booking.id}>
              <div>
                <strong>{booking.tenancy.tenant.user.name}</strong>
                <small>
                  {booking.roomType.name} ·{" "}
                  <BusinessDate value={booking.plannedCheckIn} />
                </small>
              </div>
              <Status>{label(booking.status)}</Status>
            </article>
          ))}
          {!data.bookings.length && (
            <p className="sa-empty">No booking records.</p>
          )}
        </section>
      </div>
    </div>
  );
}
