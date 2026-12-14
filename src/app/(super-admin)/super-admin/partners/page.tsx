import Link from "next/link";
import {
  BusinessHeader,
  Pagination,
  Status,
  label,
} from "@/frontend/components/super-admin/ui";
import {
  getPartnerRelationships,
  type SearchParams,
} from "@/server/repositories/super-admin";
import { effectiveSubscriptionStatus } from "@/server/services/partners/subscriptions";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const data = await getPartnerRelationships(params);
  const query = new URLSearchParams(
    Object.entries(params).filter(([, value]) => typeof value === "string") as [
      string,
      string,
    ][],
  );
  return (
    <div className="sa-page">
      <BusinessHeader
        eyebrow="External relationships"
        title="Partner PGs"
        description="Business-level visibility into partner organizations and their property listings. Private partner operations, tenants, documents, and finance remain outside this view."
      />
      <form className="sa-toolbar" method="get">
        <label>
          <span>Search relationships</span>
          <input
            name="q"
            defaultValue={data.q}
            placeholder="Organization, property, code or city"
          />
        </label>
        <label>
          <span>Organization status</span>
          <select name="status" defaultValue={data.status}>
            <option value="all">All statuses</option>
            <option value="ONBOARDING">Onboarding</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
        </label>
        <button className="sa-button" type="submit">
          Filter
        </button>
        <Link href="/super-admin/partners">Clear</Link>
      </form>
      <div className="sa-partner-grid">
        {data.rows.map((organization) => (
          <section className="sa-panel" key={organization.id}>
            <div className="sa-section-heading">
              <div>
                <p className="eyebrow">Partner organization</p>
                <h2>{organization.legalName}</h2>
              </div>
              <Status
                tone={
                  organization.status === "ACTIVE"
                    ? "good"
                    : organization.status === "SUSPENDED"
                      ? "bad"
                      : "warn"
                }
              >
                {label(organization.status)}
              </Status>
            </div>
            <p className="sa-note">
              {organization.serviceMode === "LISTING_ONLY" ? "Listing + Enquiries" : "Listing + Management"} ·{" "}
              {organization.properties.length} properties ·{" "}
              {organization._count.memberships} organization contacts
            </p>
            <p className="sa-note">Plan: {organization.subscription?.plan.name ?? "Not selected"} · Subscription: {effectiveSubscriptionStatus(organization.subscription)} · Published listings: {organization.properties.filter(p => p.publicListing?.listingStatus === "PUBLISHED").length} / {organization.subscription?.plan.publishedListingLimit ?? 0}</p>
            <div className="sa-building-list">
              {organization.properties.map((property) => (
                <article key={property.id}>
                  <div>
                    <strong>{property.name}</strong>
                    <small>
                      {property.code} ·{" "}
                      {[property.locality, property.city]
                        .filter(Boolean)
                        .join(", ")}
                    </small>
                  </div>
                  <Status
                    tone={
                      property.publicListing?.listingStatus === "PUBLISHED"
                        ? "good"
                        : "neutral"
                    }
                  >
                    {property.publicListing
                      ? `Listing ${label(property.publicListing.listingStatus)}`
                      : "No listing"}
                  </Status>
                </article>
              ))}
            </div>
            <p className="sa-boundary-note">
              Relationship view only — operational records are not queried.
            </p>
          </section>
        ))}
        {!data.rows.length && (
          <p className="sa-empty">
            No partner organizations match these filters.
          </p>
        )}
      </div>
      <Pagination
        page={data.page}
        count={data.count}
        pageSize={25}
        href={(next) => {
          query.set("page", String(next));
          return `?${query}`;
        }}
      />
      <section className="sa-panel">
        <h2>Subscriptions</h2>
        <p className="sa-note">View activation, payment state, entitlement use and audited actions in <Link href="/super-admin/subscriptions">Subscriptions →</Link>.</p>
      </section>
    </div>
  );
}
