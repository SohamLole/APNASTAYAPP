import Link from "next/link";
import { AdmissionSettings } from "@/frontend/components/admission/settings";
import Image from "next/image";
import { MutationForm } from "@/frontend/components/admin/mutation-form";
import {
  AmenityForm,
  ListingForm,
  MediaUploadForm,
  OfferingForm,
  PartnerAction,
  PropertyForm,
  RoomPricingForm,
} from "@/frontend/components/partner/forms";
import { formatMoney } from "@/shared/money";
import { AddPropertyUnitForm } from "@/frontend/components/partner/property-setup-form";
import { partnerPropertyDetail } from "@/server/repositories/partner";
import { subscriptionEligible } from "@/server/services/partners/subscriptions";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { property, amenities, subscription, actor } =
    await partnerPropertyDetail((await params).id);
  const base = `/api/partner/properties/${property.id}`;
  const listing = property.publicListing;
  const management = actor.serviceMode === "MANAGEMENT";
  const visible =
    listing?.listingStatus === "PUBLISHED" &&
    property.status === "ACTIVE" &&
    subscriptionEligible(subscription);
  const proposedSlug = `${
    property.name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "partner-pg"
  }-${property.id.slice(0, 8)}`;
  return (
    <div className="partner-page">
      <header className="portal-page-header">
        <p className="eyebrow">
          <Link href="/partner/properties">Properties</Link> / {property.code}
        </p>
        <h1>{property.name}</h1>
        <p>
          {management
            ? "Manage the licensed capacity, physical layout, prices, amenities, media and public listing."
            : "Manage the rooms, bed availability, prices, amenities, media and public listing."}
        </p>
      </header>
      {actor.role === "OWNER" && management && (
        <AdmissionSettings propertyId={property.id} />
      )}
      <div className="partner-metrics">
        <article>
          <span>Property</span>
          <strong>{property.status}</strong>
        </article>
        <article>
          <span>Listing</span>
          <strong>{listing?.listingStatus ?? "Not created"}</strong>
        </article>
        {management && (
          <article>
            <span>Licensed tenants</span>
            <strong>{property.subscriptionTenantLimit}</strong>
          </article>
        )}
        <article>
          <span>Public images</span>
          <strong>{property.media.length}</strong>
        </article>
      </div>
      <section className="partner-card" id="basics">
        <h2>Property basics & location</h2>
        <PropertyForm
          property={property}
          canManageCapacity={actor.role === "OWNER" && management}
        />
      </section>
      <section className="partner-card" id="layout">
        <div className="partner-heading">
          <div>
            <p className="eyebrow">Owner-controlled inventory</p>
            <h2>Room, flat, bed & price layout</h2>
            <p>
              {management
                ? "Property Admins use this layout for bookings and occupancy. The owner sets the layout and prices."
                : "Set the room prices and bed inventory visitors see on your listing."}
            </p>
          </div>
          <span className="partner-owner-lock">
            {property.layoutConfiguredAt
              ? "Layout configured"
              : "Setup required"}
          </span>
        </div>
        <div className="partner-building-grid">
          {property.buildings.map((building) => (
            <article className="partner-building" key={building.id}>
              <header>
                <div>
                  <strong>{building.name}</strong>
                  <small>{building.code}</small>
                </div>
                <span>{building.floors.length} floors</span>
              </header>
              {building.floors.map((floor) => (
                <section className="partner-floor" key={floor.id}>
                  <h3>{floor.name}</h3>
                  <div className="partner-unit-grid">
                    {floor.rooms.map((room) => (
                      <article className="partner-unit-card" key={room.id}>
                        <div className="partner-heading">
                          <div>
                            <strong>{room.name}</strong>
                            <small>
                              {room.kind} · {room.capacity} beds
                            </small>
                          </div>
                          <span>{room.status}</span>
                        </div>
                        <div className="partner-bed-grid compact">
                          {room.beds.map((bed) => (
                            <span
                              className={`partner-bed-chip is-${bed.status.toLowerCase()}`}
                              key={bed.id}
                              title={bed.status.replaceAll("_", " ")}
                            >
                              <i aria-hidden="true" />
                              {bed.bedCode}
                            </span>
                          ))}
                        </div>
                        <dl className="partner-price-grid">
                          <div>
                            <dt>Monthly</dt>
                            <dd>
                              {formatMoney({
                                paise: room.monthlyRentPaise ?? 0n,
                                currency: "INR",
                              })}
                            </dd>
                          </div>
                          <div>
                            <dt>Daily</dt>
                            <dd>
                              {formatMoney({
                                paise: room.dailyRentPaise ?? 0n,
                                currency: "INR",
                              })}
                            </dd>
                          </div>
                          <div>
                            <dt>Deposit</dt>
                            <dd>
                              {formatMoney({
                                paise: room.depositPaise ?? 0n,
                                currency: "INR",
                              })}
                            </dd>
                          </div>
                          <div>
                            <dt>Maintenance</dt>
                            <dd>
                              {formatMoney({
                                paise: room.maintenancePaise ?? 0n,
                                currency: "INR",
                              })}
                            </dd>
                          </div>
                        </dl>
                        {actor.role === "OWNER" && (
                          <details>
                            <summary>Edit owner pricing</summary>
                            <RoomPricingForm
                              propertyId={property.id}
                              room={room}
                            />
                          </details>
                        )}
                        {actor.role === "OWNER" && !management && (
                          <details>
                            <summary>Edit listing availability</summary>
                            <div className="partner-actions">
                              {room.beds
                                .filter((bed) =>
                                  ["VACANT", "UNAVAILABLE"].includes(
                                    bed.status,
                                  ),
                                )
                                .map((bed) => (
                                  <PartnerAction
                                    key={bed.id}
                                    endpoint={base}
                                    body={{
                                      action: "listing-availability",
                                      bedId: bed.id,
                                      status:
                                        bed.status === "VACANT"
                                          ? "UNAVAILABLE"
                                          : "VACANT",
                                    }}
                                  >
                                    {bed.bedCode} ·{" "}
                                    {bed.status === "VACANT"
                                      ? "Mark unavailable"
                                      : "Mark available"}
                                  </PartnerAction>
                                ))}
                            </div>
                          </details>
                        )}
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </article>
          ))}
        </div>
        {actor.role === "OWNER" && property.buildings.length > 0 && (
          <details className="partner-layout-add">
            <summary>Add another room or flat—even after publication</summary>
            <p>
              New owner-controlled inventory becomes available to the assigned
              Property Admin without exposing any APNASTAY-owned data.
            </p>
            <AddPropertyUnitForm
              propertyId={property.id}
              buildings={property.buildings.map((building) => ({
                id: building.id,
                name: building.name,
              }))}
            />
          </details>
        )}
      </section>
      <section className="partner-card" id="listing">
        <h2>Public listing</h2>
        <p>
          Update the public listing and add a description for prospective
          residents.
        </p>
        {listing?.listingStatus === "DRAFT" && (
          <p className="partner-alert">
            An active property, an active subscription and space in your plan
            are required to publish a draft listing.
          </p>
        )}
        {listing?.listingStatus === "PUBLISHED" && !visible && (
          <p className="partner-alert">
            This listing is saved as published but hidden from discovery until
            the property and subscription are active.
          </p>
        )}
        <ListingForm
          propertyId={property.id}
          listing={
            listing ?? {
              slug: proposedSlug,
              publicLocationLabel: [property.locality, property.city]
                .filter(Boolean)
                .join(", "),
              shortDescription: null,
              description: null,
            }
          }
        />
        {listing && (
          <div className="partner-actions">
            <PartnerAction endpoint={base} body={{ action: "publish" }}>
              Publish
            </PartnerAction>
            <PartnerAction endpoint={base} body={{ action: "pause" }}>
              Pause
            </PartnerAction>
            <PartnerAction endpoint={base} body={{ action: "draft" }}>
              Move to draft
            </PartnerAction>
            <PartnerAction
              endpoint={base}
              body={{ action: "archive" }}
              confirm="Archive this public listing? Its content will be preserved."
            >
              Archive
            </PartnerAction>
            {visible && (
              <Link className="text-link" href={`/pg/${listing.slug}`}>
                View public PG →
              </Link>
            )}
          </div>
        )}
      </section>
      <section className="partner-card" id="offerings">
        <h2>Room & sharing offerings</h2>
        <p>
          These public availability counts are managed by your business; they do
          not create APNASTAY tenancy or occupancy records.
        </p>
        <div className="partner-list">
          {property.roomTypes.map((room) => (
            <article key={room.id}>
              <div>
                <strong>
                  {room.name} · {room.sharingCapacity} sharing
                </strong>
                <p>
                  {room.monthlyRentPaise
                    ? `${formatMoney({ paise: room.monthlyRentPaise, currency: "INR" })} / month`
                    : "Price not set"}{" "}
                  ·{" "}
                  {room.partnerAvailableBeds === null
                    ? "Existing inventory"
                    : `${room.partnerAvailableBeds} of ${room.partnerTotalBeds} beds available`}
                </p>
                {room.partnerAvailableBeds !== null && !room.rooms.length && (
                  <details>
                    <summary>Edit offering</summary>
                    <OfferingForm propertyId={property.id} existing={room} />
                  </details>
                )}
              </div>
            </article>
          ))}
        </div>
        <h3>Add offering</h3>
        <OfferingForm propertyId={property.id} />
      </section>
      <section className="partner-card">
        <h2>Amenities</h2>
        <AmenityForm
          propertyId={property.id}
          amenities={amenities}
          selected={property.amenities.map((a) => a.amenityId)}
        />
      </section>
      <section className="partner-card">
        <h2>Public house rules</h2>
        <div className="partner-list">
          {property.rules.map((rule) => (
            <article key={rule.id}>
              <div>
                <strong>{rule.title}</strong>
                <p>{rule.description}</p>
              </div>
              <PartnerAction
                endpoint={base}
                body={{ action: "remove-rule", ruleId: rule.id }}
                confirm="Remove this rule?"
              >
                Remove
              </PartnerAction>
            </article>
          ))}
        </div>
        <MutationForm
          endpoint={base}
          fixed={{ action: "rule" }}
          submit="Add rule"
          fields={[
            { name: "title", label: "Rule title", required: true },
            {
              name: "description",
              label: "Details",
              required: true,
              multiline: true,
              maxLength: 2000,
            },
          ]}
        />
      </section>
      <section className="partner-card">
        <h2>Public images</h2>
        <div className="partner-media-grid">
          {property.media.map((media) => (
            <article key={media.id}>
              <Image
                src={media.storageKey}
                alt={media.altText}
                width={320}
                height={240}
              />
              <strong>{media.altText}</strong>
              <small>
                {media.category}
                {media.isCover ? " · Cover" : ""}
              </small>
              <PartnerAction
                endpoint={base}
                body={{ action: "remove-media", mediaId: media.id }}
                confirm="Remove this image from the public listing?"
              >
                Remove
              </PartnerAction>
            </article>
          ))}
        </div>
        <MediaUploadForm propertyId={property.id} />
      </section>
    </div>
  );
}
