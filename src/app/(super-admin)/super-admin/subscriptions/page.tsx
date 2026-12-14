import { BusinessHeader, Status } from "@/frontend/components/super-admin/ui";
import {
  SuperAdminAction,
  SubscriptionPlanChangeForm,
} from "@/frontend/components/super-admin/forms";
import { superAdminSubscriptions } from "@/server/repositories/partner-subscriptions-admin";
import { effectiveSubscriptionStatus } from "@/server/services/partners/subscriptions";
import { formatMoney } from "@/shared/money";

export default async function Page() {
  const { subscriptions, plans } = await superAdminSubscriptions();
  return (
    <div className="sa-page">
      <BusinessHeader
        eyebrow="Partner business"
        title="Subscriptions"
        description="Review Partner management subscriptions by PG property and licensed tenant capacity. Manual actions are audited; no gateway payment is recorded."
      />
      {subscriptions.map((sub) => {
        const published = sub.organization.properties.filter(
          (p) => p.publicListing?.listingStatus === "PUBLISHED",
        ).length;
        const status = effectiveSubscriptionStatus(sub);
        const portfolioPrice =
          sub.plan.pricePaise +
          sub.organization.properties.reduce((total, property) => {
            const additional = Math.max(
              0,
              property.subscriptionTenantLimit -
                sub.plan.includedTenantsPerProperty,
            );
            return (
              total +
              sub.plan.propertyBasePricePaise +
              BigInt(additional) * sub.plan.additionalTenantPricePaise
            );
          }, 0n);
        return (
          <section className="sa-panel" key={sub.id}>
            <div className="sa-section-heading">
              <div>
                <p className="eyebrow">
                  {sub.organization.brandName || sub.organization.legalName}
                </p>
                <h2>
                  {sub.plan.name} ·{" "}
                  {formatMoney({ paise: portfolioPrice, currency: "INR" })} /{" "}
                  {sub.plan.billingInterval.toLowerCase()}
                </h2>
              </div>
              <Status
                tone={
                  status === "ACTIVE"
                    ? "good"
                    : status === "PENDING"
                      ? "warn"
                      : "bad"
                }
              >
                {status}
              </Status>
            </div>
            <div className="sa-subscription-facts">
              <p>
                Properties:{" "}
                <strong>{sub.organization.properties.length}</strong>
              </p>
              <p>
                Licensed tenant capacity:{" "}
                <strong>
                  {sub.organization.properties.reduce(
                    (total, property) =>
                      total + property.subscriptionTenantLimit,
                    0,
                  )}
                </strong>
              </p>
              <p>
                Published listings:{" "}
                <strong>
                  {published} / {sub.plan.publishedListingLimit}
                </strong>
              </p>
              <p>
                Activation:{" "}
                <strong>
                  {sub.paymentState === "MANUALLY_ACTIVATED"
                    ? "Manual / no gateway payment"
                    : "Pending / no gateway payment recorded"}
                </strong>
              </p>
              <p>
                Started:{" "}
                <strong>
                  {sub.startedAt?.toLocaleDateString("en-IN") ?? "—"}
                </strong>
              </p>
              <p>
                Period end:{" "}
                <strong>
                  {sub.currentPeriodEnd?.toLocaleDateString("en-IN") ?? "—"}
                </strong>
              </p>
              <p>
                Renewal:{" "}
                <strong>
                  {sub.cancelAtPeriodEnd
                    ? "Cancelled at period end"
                    : (sub.renewalAt?.toLocaleDateString("en-IN") ??
                      "No automatic charge scheduled")}
                </strong>
              </p>
              <p>
                Requested plan:{" "}
                <strong>{sub.requestedPlan?.name ?? "None"}</strong>
              </p>
            </div>
            <div className="sa-building-list">
              {sub.organization.properties.map((property) => {
                const additional = Math.max(
                  0,
                  property.subscriptionTenantLimit -
                    sub.plan.includedTenantsPerProperty,
                );
                const price =
                  sub.plan.propertyBasePricePaise +
                  BigInt(additional) * sub.plan.additionalTenantPricePaise;
                return (
                  <article key={property.id}>
                    <div>
                      <strong>{property.name}</strong>
                      <small>
                        {property.subscriptionTenantLimit} licensed tenants ·{" "}
                        {sub.plan.includedTenantsPerProperty} included
                      </small>
                    </div>
                    <span>
                      {formatMoney({ paise: price, currency: "INR" })}
                    </span>
                  </article>
                );
              })}
            </div>
            <div className="sa-subscription-actions">
              {status !== "ACTIVE" && (
                <SuperAdminAction
                  endpoint={`/api/super-admin/subscriptions/${sub.id}`}
                  body={{ action: "activate" }}
                  confirm="Manually activate this subscription for a new period? No payment will be recorded."
                >
                  Activate manually
                </SuperAdminAction>
              )}
              {status === "ACTIVE" && (
                <SuperAdminAction
                  endpoint={`/api/super-admin/subscriptions/${sub.id}`}
                  body={{ action: "suspend" }}
                  confirm="Suspend this subscription? Its published listings will immediately leave public discovery."
                >
                  Suspend
                </SuperAdminAction>
              )}
              {status !== "CANCELLED" && (
                <SuperAdminAction
                  endpoint={`/api/super-admin/subscriptions/${sub.id}`}
                  body={{ action: "cancel" }}
                  confirm="Cancel this subscription now? Its listings will immediately leave public discovery."
                >
                  Cancel
                </SuperAdminAction>
              )}
              <SubscriptionPlanChangeForm
                id={sub.id}
                plans={plans}
                currentPlanId={sub.planId}
              />
            </div>
            <h3>History</h3>
            <div className="sa-building-list">
              {sub.events.map((event) => (
                <article key={event.id}>
                  <div>
                    <strong>{event.type.replaceAll("_", " ")}</strong>
                    <small>
                      {event.source.replaceAll("_", " ")} ·{" "}
                      {event.fromStatus ?? "—"} → {event.toStatus ?? "—"} ·{" "}
                      {event.fromPlanCode ?? "—"} → {event.toPlanCode ?? "—"}
                      {event.note ? ` · ${event.note}` : ""}
                    </small>
                  </div>
                  <time>{event.createdAt.toLocaleDateString("en-IN")}</time>
                </article>
              ))}
            </div>
          </section>
        );
      })}
      {!subscriptions.length && (
        <section className="sa-panel">
          <p>No Partner subscriptions selected yet.</p>
        </section>
      )}
    </div>
  );
}
