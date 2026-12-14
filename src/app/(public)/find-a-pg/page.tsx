import Link from "next/link";
import {
  LOCATION_MAX_LENGTH,
  type SearchParams,
} from "@/domain/discovery/search";
import { ArchitecturalPlaceholder } from "@/frontend/components/discovery/architectural-placeholder";
import { OwnershipMark } from "@/frontend/components/discovery/ownership-mark";
import { PropertyImage } from "@/frontend/components/discovery/property-image";
import { FormField } from "@/frontend/components/ui/form-field";
import { findPgMatches } from "@/server/agents/pg-discovery-visits";
import { formatBusinessDate } from "@/shared/dates";
import { formatMoney } from "@/shared/money";
import styles from "@/frontend/components/discovery/pg-guide.module.css";

export const metadata = {
  title: "Guided PG search",
  description: "Find PGs within your budget and request a property visit.",
  robots: { index: false, follow: true },
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const result = await findPgMatches(query);
  const matches = result.status === "matches" ? result : null;
  const value = (name: string, limit: number) => {
    const entry = query[name];
    return typeof entry === "string" ? entry.slice(0, limit) : "";
  };

  return (
    <div className={styles.guide}>
      <div className="container">
        <header className={styles.header}>
          <Link className="text-link" href="/pg">
            ← Browse all PGs
          </Link>
          <h1>Find a PG. Plan a visit.</h1>
          <p>
            Search for a PG with a room available now and request a time to see
            it.
          </p>
        </header>
        <form action="/find-a-pg" className={styles.search}>
          <FormField
            id="guide-location"
            name="location"
            label="City or neighbourhood"
            placeholder="e.g. Baner, Pune"
            defaultValue={
              matches?.preferences.location ??
              value("location", LOCATION_MAX_LENGTH)
            }
            maxLength={LOCATION_MAX_LENGTH}
            required
          />
          <FormField
            id="guide-budget"
            name="maxRent"
            label="Max monthly rent (₹)"
            type="number"
            min="1"
            max="1000000"
            step="0.01"
            placeholder="Any budget"
            defaultValue={matches?.preferences.maxRent ?? value("maxRent", 10)}
          />
          <FormField
            id="guide-move-in"
            name="moveIn"
            label="Target move-in (optional)"
            type="date"
            min={result.today}
            defaultValue={matches?.preferences.moveIn ?? value("moveIn", 10)}
          />
          <button className="button" type="submit">
            Find matching PGs
          </button>
        </form>
        {result.status === "invalid" && (
          <p role="alert" className={styles.notice}>
            {result.message}
          </p>
        )}
        {result.status === "unavailable" && (
          <p role="alert" className={styles.notice}>
            We couldn’t load matching PGs. Try searching again in a moment.
          </p>
        )}
        {matches && (
          <section
            className={styles.results}
            aria-labelledby="guide-results-title"
          >
            <div className={styles.resultsHeading}>
              <h2 id="guide-results-title">
                {matches.total ? "Matching PGs" : "No matching PGs"}
              </h2>
              <p>
                {matches.total
                  ? `${matches.total} ${matches.total === 1 ? "PG" : "PGs"} in your search`
                  : "Try a nearby area or a higher monthly budget."}
              </p>
            </div>
            {matches.total > 0 && (
              <p className={styles.availability}>
                {matches.preferences.moveIn && (
                  <>
                    Target move-in:{" "}
                    <strong>
                      {formatBusinessDate(matches.preferences.moveIn)}
                    </strong>
                    .{" "}
                  </>
                )}
                Availability shown is for today. Confirm your move-in date with
                the property team.
              </p>
            )}
            {matches.properties.length ? (
              <div className={styles.grid}>
                {matches.properties.map((property) => {
                  const visit = new URLSearchParams();
                  if (matches.preferences.moveIn)
                    visit.set("moveIn", matches.preferences.moveIn);
                  const details = `/pg/${property.slug}${visit.size ? `?${visit}` : ""}`;
                  return (
                    <article className={styles.card} key={property.slug}>
                      <div className={styles.media}>
                        {property.coverImagePath ? (
                          <PropertyImage
                            src={property.coverImagePath}
                            name={property.name}
                          />
                        ) : (
                          <ArchitecturalPlaceholder />
                        )}
                      </div>
                      <div className={styles.cardBody}>
                        <OwnershipMark ownership={property.ownership} />
                        <div>
                          <h3>{property.name}</h3>
                          {property.publicLocationLabel && (
                            <p>{property.publicLocationLabel}</p>
                          )}
                        </div>
                        <div className={styles.room}>
                          <p>
                            <strong>{property.room.name}</strong>
                            <span>Available now</span>
                          </p>
                          <p>
                            <strong>
                              {formatMoney({
                                paise: BigInt(property.room.rentPaise),
                                currency: property.currency,
                              })}
                            </strong>
                            <span>per bed / month</span>
                          </p>
                        </div>
                        <div className={styles.actions}>
                          <Link className="button" href={`${details}#visit`}>
                            Request a visit
                            <span className="sr-only"> at {property.name}</span>
                          </Link>
                          <Link className="text-link" href={details}>
                            View PG
                            <span className="sr-only"> {property.name}</span>
                          </Link>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <Link
                className="button button-secondary"
                href={
                  matches.total
                    ? `/find-a-pg?${new URLSearchParams(matches.preferences)}`
                    : "/pg"
                }
              >
                {matches.total
                  ? "Back to first result page"
                  : "Browse all published PGs"}
              </Link>
            )}
            {matches.properties.length > 0 && matches.pages > 1 && (
              <nav className="pg-pagination" aria-label="Matching PG pages">
                {matches.page > 1 && (
                  <Link
                    className="button button-secondary"
                    href={`/find-a-pg?${new URLSearchParams({ ...matches.preferences, page: String(matches.page - 1) })}`}
                  >
                    Previous
                  </Link>
                )}
                <span>
                  Page {matches.page} of {matches.pages}
                </span>
                {matches.page < matches.pages && (
                  <Link
                    className="button"
                    href={`/find-a-pg?${new URLSearchParams({ ...matches.preferences, page: String(matches.page + 1) })}`}
                  >
                    Next
                  </Link>
                )}
              </nav>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
