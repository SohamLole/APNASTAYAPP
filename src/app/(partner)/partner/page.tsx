import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePortal } from "@/server/authorization/guards";
import { partnerWorkspace } from "@/server/repositories/partner";
import { effectiveSubscriptionStatus } from "@/server/services/partners/subscriptions";
export default async function Page() {
  const user = await requirePortal("partner");
  if (!user.partnerMemberships.length) redirect("/partner/onboarding");
  const { organization, actor } = await partnerWorkspace();
  if (actor.serviceMode === "LISTING_ONLY") redirect("/partner/listings");
  const subscription = organization.subscription;
  const status = effectiveSubscriptionStatus(subscription);
  const admins = organization.properties.reduce(
    (total, property) => total + property._count.admins,
    0,
  );
  const tenants = organization.properties.reduce(
    (total, property) => total + property._count.tenancies,
    0,
  );
  return (
    <div className="partner-page">
      <header className="portal-page-header">
        <p className="eyebrow">Partner dashboard</p>
        <h1>{organization.brandName || organization.legalName}</h1>
        <p>Manage your properties, residents, admins and subscription.</p>
      </header>
      <div className="partner-metrics">
        <article>
          <span>Properties</span>
          <strong>{organization.properties.length}</strong>
        </article>
        <article>
          <span>Property Admins</span>
          <strong>{admins}</strong>
        </article>
        <article>
          <span>Active residents</span>
          <strong>{tenants}</strong>
        </article>
        <article>
          <span>Plan</span>
          <strong>{subscription?.plan.name ?? "Not selected"}</strong>
        </article>
      </div>
      <div className="partner-grid">
        <section className="partner-card">
          <h2>Management subscription</h2>
          <p>
            Status: <strong>{status.replaceAll("_", " ")}</strong>
          </p>
          <p>
            Payment / activation:{" "}
            {subscription?.paymentState === "MANUALLY_ACTIVATED"
              ? "Manually activated; no gateway payment recorded"
              : "Activation pending; no gateway payment recorded"}
          </p>
          <p>
            Licensed portfolio: {organization.properties.length} PGs ·{" "}
            {organization.properties.reduce(
              (total, property) => total + property.subscriptionTenantLimit,
              0,
            )}{" "}
            tenant slots
          </p>
          {subscription?.currentPeriodEnd && (
            <p>
              Current period ends:{" "}
              {subscription.currentPeriodEnd.toLocaleDateString("en-IN")}
            </p>
          )}
          <Link className="text-link" href="/partner/subscription">
            Manage subscription →
          </Link>
        </section>
        <section className="partner-card">
          <h2>Next actions</h2>
          <ul>
            {!organization.properties.length && (
              <li>
                <Link href="/partner/properties/new">
                  Add your first PG property
                </Link>
              </li>
            )}
            {organization.properties.some((p) => !p.publicListing) && (
              <li>
                <Link href="/partner/properties">
                  Complete public listing information
                </Link>
              </li>
            )}
            {organization.properties.some((p) => !p._count.admins) && (
              <li>
                <Link href="/partner/admins">
                  Assign a Property Admin to each operational PG
                </Link>
              </li>
            )}
            {status === "NONE" && (
              <li>
                <Link href="/partner/subscription">
                  Choose a subscription plan
                </Link>
              </li>
            )}
            {status === "PENDING" && (
              <li>Plan selected. Activation is pending with APNASTAY.</li>
            )}
            {status === "EXPIRED" && (
              <li>
                Subscription period ended. Listings are hidden from public
                discovery until reactivated.
              </li>
            )}
            {!organization.properties.length && status !== "NONE" && (
              <li>Prepare a PG listing to use your plan.</li>
            )}
          </ul>
        </section>
      </div>
      <section className="partner-card">
        <div className="partner-heading">
          <h2>Your properties</h2>
          <Link className="button" href="/partner/properties/new">
            Add PG property
          </Link>
        </div>
        <div className="partner-list">
          {organization.properties.map((p) => (
            <article key={p.id}>
              <div>
                <Link href={`/partner/properties/${p.id}`}>
                  <strong>{p.name}</strong>
                </Link>
                <p>
                  {[p.locality, p.city].filter(Boolean).join(", ") ||
                    "Location to add"}
                  {" · "}
                  {p._count.tenancies} / {p.subscriptionTenantLimit} residents
                  {" · "}
                  {p._count.admins} admins
                </p>
              </div>
              <span>{p.publicListing?.listingStatus ?? "No listing"}</span>
            </article>
          ))}
          {!organization.properties.length && <p>No properties yet.</p>}
        </div>
      </section>
    </div>
  );
}
