import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPropertyDetails } from "@/server/repositories/public-properties";
import { ArchitecturalPlaceholder } from "@/frontend/components/discovery/architectural-placeholder";
import { PropertyImage } from "@/frontend/components/discovery/property-image";
import { OwnershipMark } from "@/frontend/components/discovery/ownership-mark";
import { formatMoney } from "@/shared/money";
import { bedAvailabilityLabel } from "@/domain/discovery/public-property";
import { PropertyEnquiryForm } from "@/frontend/components/discovery/property-enquiry-form";
import { readWebsiteCampaign } from "@/domain/leads/enquiries";
import { moveInDateSchema, visitDates } from "@/domain/discovery/visits";
import { getEnv } from "@/server/config/env";

const load = cache(async (slug: string) => {
  try {
    return { property: await getPropertyDetails(slug), unavailable: false };
  } catch {
    console.error(JSON.stringify({ event: "public_details_unavailable" }));
    return { property: null, unavailable: true };
  }
});
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { property } = await load((await params).slug);
  return property
    ? {
        title: `${property.name}${property.publicLocationLabel ? ` | ${property.publicLocationLabel}` : ""}`,
        description: property.shortDescription ?? undefined,
        alternates: { canonical: `/pg/${property.slug}` },
        robots: { index: process.env.NODE_ENV === "production", follow: true },
      }
    : { title: "PG unavailable", robots: { index: false, follow: true } };
}
const money = (value: string | null, missing = "Contact for pricing") =>
  value === null
    ? missing
    : formatMoney({ paise: BigInt(value), currency: "INR" });
export default async function PropertyPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { property: p, unavailable } = await load((await params).slug);
  if (unavailable)
    return (
      <div className="container pg-details">
        <h1>We couldn’t load this PG just now.</h1>
        <p>Please try again in a moment.</p>
        <Link className="button" href="/pg">
          Browse PGs
        </Link>
      </div>
    );
  if (!p) notFound();
  const replyFrom =
    p.ownership === "APNASTAY" ? "The APNASTAY team" : "The PG owner";
  const query = await searchParams;
  const campaign = readWebsiteCampaign(query);
  const timeZone = getEnv().APP_TIMEZONE;
  const dates = visitDates(timeZone);
  const moveIn = moveInDateSchema.safeParse(query.moveIn).data;
  return (
    <article className="container pg-details">
      <nav aria-label="Breadcrumb">
        <Link className="text-link" href="/pg">
          ← All PGs
        </Link>
      </nav>
      <div
        className={`pg-gallery ${p.media.length < 2 ? "pg-gallery-single" : ""}`}
        aria-label="Property photographs"
        tabIndex={p.media.length > 1 ? 0 : undefined}
      >
        {p.media.length ? (
          p.media.map((m, i) => (
            <figure key={m.src}>
              <PropertyImage
                src={m.src}
                name={m.alt}
                placement={
                  p.media.length === 1
                    ? "gallery-single"
                    : i === 0
                      ? "gallery-cover"
                      : "gallery-photo"
                }
                eager={i === 0}
              />
              <figcaption>
                <span className="sr-only">Property photograph </span>
                {i + 1} / {p.media.length}
              </figcaption>
            </figure>
          ))
        ) : (
          <ArchitecturalPlaceholder />
        )}
      </div>
      <header className="pg-identity">
        <div>
          <OwnershipMark ownership={p.ownership} />
          <h1>{p.name}</h1>
          <p>{p.publicLocationLabel ?? "Location details to come"}</p>
        </div>
        <div className="pg-action">
          <p>
            {p.startingRentPaise && <span>From </span>}
            <strong>{money(p.startingRentPaise)}</strong>
            {p.startingRentPaise && <span> / month</span>}
          </p>
          <p>{bedAvailabilityLabel(p.availableBeds)}</p>
          <a className="button" href="#rooms">
            Check rooms <span aria-hidden="true">↗</span>
          </a>
          {p.acceptsEnquiries && (
            <>
              <a className="text-link" href="#visit">
                Request a visit
              </a>
              <a className="text-link" href="#enquiry">
                {p.ownership === "APNASTAY"
                  ? "Send an enquiry"
                  : "Contact the PG owner"}
              </a>
            </>
          )}
        </div>
      </header>
      <nav className="pg-section-nav" aria-label="Property sections">
        <a href="#overview">Overview</a>
        <a href="#rooms">Rooms</a>
        {p.acceptsEnquiries && <a href="#visit">Visits</a>}
        <a href="#amenities">Amenities</a>
        <a href="#rules">House rules</a>
        <a href="#location">Location</a>
        {p.acceptsEnquiries && <a href="#enquiry">Enquiry</a>}
      </nav>
      {p.acceptsEnquiries && (
        <section
          id="enquiry"
          className="pg-detail-section"
          aria-labelledby="enquiry-title"
        >
          <h2 id="enquiry-title">Send an enquiry</h2>
          <p>
            {replyFrom} will receive your message and email address to reply to
            this enquiry.
          </p>
          <PropertyEnquiryForm
            slug={p.slug}
            campaign={campaign}
            replyFrom={replyFrom}
          />
        </section>
      )}
      <section id="overview" className="pg-detail-section">
        <p className="eyebrow">THE PLACE</p>
        <h2>A closer look.</h2>
        <p className="pg-description">
          {p.description ??
            p.shortDescription ??
            "More property information will be added by the operator."}
        </p>
      </section>
      <section id="rooms" className="pg-detail-section">
        <p className="eyebrow">YOUR OWN CORNER</p>
        <h2>Room to make yourself at home.</h2>
        <p>
          Compare monthly rent per bed and security deposits. Availability
          reflects the current inventory; a bed is not held by viewing it.
        </p>
        <div className="pg-offerings">
          {p.offerings.length ? (
            p.offerings.map((o, i) => (
              <div className="pg-offering" key={`${o.slug}-${i}`}>
                <div className="pg-sharing-symbol" aria-hidden="true">
                  {String(o.sharingCapacity).padStart(2, "0")}
                </div>
                <div>
                  <h3>{o.name}</h3>
                  <p>
                    {o.sharingCapacity}{" "}
                    {o.sharingCapacity === 1 ? "person" : "people"} per room
                  </p>
                  <p className="pg-availability">
                    {bedAvailabilityLabel(o.availableBeds)}
                  </p>
                </div>
                <div className="pg-offering-price">
                  <strong>{money(o.monthlyRentPaise)}</strong>
                  {o.monthlyRentPaise && <p>per bed / month</p>}
                  {o.dailyRentPaise && <p>Daily: {money(o.dailyRentPaise)}</p>}
                  <p>
                    Deposit: {money(o.depositPaise, "Confirm with operator")}
                  </p>
                  <p>
                    Maintenance: {money(o.maintenancePaise, "Included / none")}
                  </p>
                </div>
              </div>
            ))
          ) : (
            <p>Public room options have not been configured yet.</p>
          )}
        </div>
      </section>
      {p.acceptsEnquiries && (
        <section
          id="visit"
          className="pg-detail-section"
          aria-labelledby="visit-title"
        >
          <h2 id="visit-title">Request a visit</h2>
          <p>
            Choose a preferred date and time window. {replyFrom} will receive
            your request and can confirm the appointment by email.
          </p>
          <PropertyEnquiryForm
            slug={p.slug}
            campaign={campaign}
            replyFrom={replyFrom}
            visit={{
              ...dates,
              timeZone,
              moveIn: moveIn && moveIn >= dates.today ? moveIn : undefined,
            }}
          />
        </section>
      )}
      <div className="pg-detail-columns">
        <section id="amenities" className="pg-detail-section">
          <p className="eyebrow">EVERYDAY COMFORT</p>
          <h2>What’s included.</h2>
          {p.amenities?.length ? (
            [...new Set(p.amenities.map((a) => a.category))].map((category) => (
              <div className="pg-amenity-group" key={category}>
                <h3>{category}</h3>
                <ul>
                  {p.amenities
                    ?.filter((a) => a.category === category)
                    .map((a) => (
                      <li key={a.slug}>{a.name}</li>
                    ))}
                </ul>
              </div>
            ))
          ) : (
            <p>Amenity details will be added by the operator.</p>
          )}
        </section>
        <section id="rules" className="pg-detail-section">
          <p className="eyebrow">LIVING TOGETHER</p>
          <h2>A few house rules.</h2>
          {p.rules.length ? (
            <ul className="pg-rules">
              {p.rules.map((rule, i) => (
                <li key={i}>
                  <h3>{rule.title}</h3>
                  <p>{rule.description}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p>
              Confirm house rules with the operator before planning your stay.
            </p>
          )}
        </section>
      </div>
      <section id="location" className="pg-detail-section pg-location">
        <div>
          <p className="eyebrow">THE NEIGHBOURHOOD</p>
          <h2>{p.publicLocationLabel ?? "Location"}</h2>
          {p.fullAddress ? (
            <p>{p.fullAddress}</p>
          ) : (
            <p>
              The full street address is not published. Confirm directions with
              the operator.
            </p>
          )}
        </div>
        <div className="pg-location-portal" aria-hidden="true" />
      </section>
      <section className="pg-detail-section">
        <h2>Resident perspectives.</h2>
        <p>
          Verified-stay reviews will appear here as residents complete eligible
          stays.
        </p>
      </section>
    </article>
  );
}
