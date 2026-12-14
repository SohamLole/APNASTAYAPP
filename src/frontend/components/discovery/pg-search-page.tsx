import Link from "next/link";
import { logServerError } from "@/server/security/diagnostics";
import { HomepageSearch } from "./homepage-search";
import { PublicPropertyTile } from "./public-property-tile";
import { ArchitecturalPlaceholder } from "./architectural-placeholder";
import { SearchFiltersPanel } from "./search-filters";
import guideStyles from "./pg-guide.module.css";
import {
  parseSearch,
  searchHref,
  type SearchParams,
  type SearchFilters,
} from "@/domain/discovery/search";
import {
  getSearchOptions,
  searchPublicProperties,
} from "@/server/repositories/public-properties";

export async function PGSearchPage({ params }: { params: SearchParams }) {
  let filters: SearchFilters = parseSearch({});
  let validation = "";
  try {
    filters = parseSearch(params);
  } catch (error) {
    validation = error instanceof Error ? error.message : "Check your filters.";
  }
  let data: Awaited<ReturnType<typeof searchPublicProperties>> | null = null;
  let options: Awaited<ReturnType<typeof getSearchOptions>> = {
    sharing: [],
    amenities: [],
  };
  let unavailable = false;
  if (!validation) {
    try {
      [data, options] = await Promise.all([
        searchPublicProperties(filters),
        getSearchOptions(),
      ]);
    } catch (error) {
      unavailable = true;
      logServerError("public_search_unavailable", error);
    }
  }
  const chips: { label: string; change: Partial<SearchFilters> }[] = [
    ...(filters.location
      ? [{ label: filters.location, change: { location: "" } }]
      : []),
    ...(filters.minRent
      ? [{ label: `Min ₹${filters.minRent}`, change: { minRent: undefined } }]
      : []),
    ...(filters.maxRent
      ? [{ label: `Max ₹${filters.maxRent}`, change: { maxRent: undefined } }]
      : []),
    ...(filters.sharing
      ? [
          {
            label:
              options.sharing.find((s) => s.slug === filters.sharing)?.name ??
              filters.sharing,
            change: { sharing: "" },
          },
        ]
      : []),
    ...(filters.available
      ? [{ label: "Available now", change: { available: false } }]
      : []),
    ...filters.amenities.map((slug) => ({
      label: options.amenities.find((a) => a.slug === slug)?.name ?? slug,
      change: { amenities: filters.amenities.filter((a) => a !== slug) },
    })),
  ];
  const guide = new URLSearchParams();
  if (filters.location) guide.set("location", filters.location);
  if (filters.location && filters.maxRent)
    guide.set("maxRent", filters.maxRent);
  return (
    <div className="pg-search">
      <header className="pg-search-header">
        <div className="container">
          <p className="eyebrow">FIND YOUR SPACE</p>
          <h1>
            Find a PG that
            <br />
            fits your life.
          </h1>
          <p>Room to settle in. A neighbourhood to call yours.</p>
          <HomepageSearch
            key={filters.location}
            initialLocation={filters.location}
          />
          <Link
            className={`text-link ${guideStyles.entry}`}
            href={`/find-a-pg${guide.size ? `?${guide}` : ""}`}
          >
            Guided search and visits <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </header>
      <div className="container pg-search-body">
        {validation && (
          <p className="search-error" role="alert">
            {validation}
          </p>
        )}
        <SearchFiltersPanel
          key={searchHref(filters)}
          filters={filters}
          options={options}
        />
        {filters.location && (
          <p className="search-context">
            Searching around <strong>{filters.location}</strong>
          </p>
        )}
        {chips.length > 0 && (
          <nav className="pg-active-filters" aria-label="Active filters">
            {chips.map((chip) => (
              <Link
                key={chip.label}
                href={searchHref(filters, { ...chip.change, page: 1 })}
                aria-label={`Remove ${chip.label} filter`}
              >
                {chip.label}
                <span aria-hidden="true">×</span>
              </Link>
            ))}
            <Link href="/pg">Clear all filters</Link>
          </nav>
        )}
        <div className="pg-results-heading">
          <h2>Your next place</h2>
          <p role="status">
            {data
              ? `${data.total} ${data.total === 1 ? "PG" : "PGs"} found`
              : "Explore published stays"}
          </p>
        </div>
        {data?.properties.length ? (
          <div className="property-grid pg-results">
            {data.properties.map((property) => (
              <PublicPropertyTile
                key={property.slug}
                property={property}
                discovery
              />
            ))}
          </div>
        ) : (
          <section className="pg-empty">
            <ArchitecturalPlaceholder />
            <div>
              <h2>
                {unavailable
                  ? "We couldn’t load stays just now."
                  : validation
                    ? "Let’s adjust those filters."
                    : "No PGs match all of those filters yet."}
              </h2>
              <p>
                {unavailable
                  ? "Please try again in a moment."
                  : "Try another locality, broaden your budget, or explore all published PGs."}
              </p>
              <Link className="button" href="/pg">
                Browse all PGs
              </Link>
            </div>
          </section>
        )}
        {data && data.pages > 1 && (
          <nav className="pg-pagination" aria-label="Search pages">
            {filters.page > 1 && (
              <Link
                className="button button-secondary"
                href={searchHref(filters, { page: filters.page - 1 })}
              >
                Previous
              </Link>
            )}
            <span>
              Page {filters.page} of {data.pages}
            </span>
            {filters.page < data.pages && (
              <Link
                className="button"
                href={searchHref(filters, { page: filters.page + 1 })}
              >
                Next
              </Link>
            )}
          </nav>
        )}
      </div>
    </div>
  );
}
