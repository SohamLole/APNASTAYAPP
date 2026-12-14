import Link from "next/link";
import {
  PUBLIC_COVER_PATTERN,
  bedAvailabilityLabel,
  type PublicProperty,
} from "@/domain/discovery/public-property";
import { formatMoney } from "@/shared/money";
import { ArchitecturalPlaceholder } from "./architectural-placeholder";
import { OwnershipMark } from "./ownership-mark";
import { PropertyImage } from "./property-image";
export function PublicPropertyTile({
  property,
  handoff = false,
  supportingImage,
  mediaFormat = "landscape",
  discovery = false,
}: {
  property: PublicProperty;
  handoff?: boolean;
  /** A distinct, genuine, approved public photograph when one is supplied. */
  supportingImage?: { src: string; alt: string };
  mediaFormat?: "landscape" | "portrait" | "wide";
  discovery?: boolean;
}) {
  const href = `/pg/${property.slug}`;
  const secondary =
    property.coverImagePath &&
    supportingImage &&
    supportingImage.src !== property.coverImagePath &&
    PUBLIC_COVER_PATTERN.test(supportingImage.src)
      ? supportingImage
      : null;
  return (
    <article className={`property-tile property-format-${mediaFormat}`}>
      <div className="property-media">
        <div className="property-image">
          {property.coverImagePath ? (
            <PropertyImage src={property.coverImagePath} name={property.name} />
          ) : (
            <ArchitecturalPlaceholder />
          )}
        </div>
        {secondary && (
          <div className="property-media-secondary">
            <PropertyImage
              src={secondary.src}
              name={secondary.alt}
              fallback="omit"
              placement="inset"
            />
          </div>
        )}
      </div>
      <div className="property-meta">
        <OwnershipMark ownership={property.ownership} />
        {property.publicLocationLabel && <p>{property.publicLocationLabel}</p>}
      </div>
      <h3>
        {handoff ? (
          property.name
        ) : (
          <Link href={href}>
            {property.name}
            <span aria-hidden="true">↗</span>
          </Link>
        )}
      </h3>
      <p className="property-rent">
        {property.startingRentPaise ? (
          <>
            From{" "}
            <strong>
              {formatMoney({
                paise: BigInt(property.startingRentPaise),
                currency: property.currency,
              })}
            </strong>
            <span> / month</span>
          </>
        ) : (
          "Contact for pricing"
        )}
      </p>
      {property.shortDescription && (
        <p className="property-description">{property.shortDescription}</p>
      )}
      <p className="pg-availability">
        {bedAvailabilityLabel(property.availableBeds)}
      </p>
      {discovery && (
        <div className="pg-tile-facts">
          <p>{property.sharingTypes?.join(" · ") || "Room options to come"}</p>
          <p>
            {property.amenities
              ?.slice(0, 3)
              .map((a) => a.name)
              .join(" · ")}
          </p>
          <Link className="text-link" href={href}>
            View PG <span aria-hidden="true">↗</span>
          </Link>
        </div>
      )}
    </article>
  );
}
