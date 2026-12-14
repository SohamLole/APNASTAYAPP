import Link from "next/link";
import { notFound } from "next/navigation";
import { MutationForm } from "@/frontend/components/admin/mutation-form";
import {
  OrganizationForm,
  PartnerAction,
} from "@/frontend/components/partner/forms";
import {
  EnquiryInbox,
  type EnquiryInboxParams,
} from "@/frontend/components/leads/enquiry-inbox";
import { formatMoney } from "@/shared/money";
import {
  availablePartnerPlans,
  partnerManagementOverview,
  partnerWorkspace,
} from "@/server/repositories/partner";
import { effectiveSubscriptionStatus } from "@/server/services/partners/subscriptions";

const heading = (label: string, title: string, description: string) => (
  <header className="portal-page-header">
    <p className="eyebrow">{label}</p>
    <h1>{title}</h1>
    <p>{description}</p>
  </header>
);
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<EnquiryInboxParams>;
}) {
  const { section } = await params;
  if (
    ![
      "properties",
      "residents",
      "operations",
      "listings",
      "enquiries",
      "subscription",
      "organization",
      "team",
      "admins",
      "settings",
    ].includes(section)
  )
    notFound();
  const { actor, organization: org, account } = await partnerWorkspace();
  const listingOnly = actor.serviceMode === "LISTING_ONLY";
  if (listingOnly && ["residents", "operations", "admins"].includes(section))
    notFound();
  if (section === "enquiries") {
    if (!listingOnly || actor.role !== "OWNER") notFound();
    return <EnquiryInbox workspace="partner" query={await searchParams} />;
  }
  const sub = org.subscription;
  const published = org.properties.filter(
    (p) => p.publicListing?.listingStatus === "PUBLISHED",
  ).length;
  if (section === "properties")
    return (
      <div className="partner-page">
        {heading(
          "Portfolio",
          "Properties",
          "Manage each physical PG and its public listing separately.",
        )}
        <div className="partner-heading">
          <p>{org.properties.length} properties</p>
          <Link className="button" href="/partner/properties/new">
            Add PG property
          </Link>
        </div>
        <section className="partner-card partner-list">
          {org.properties.map((p) => (
            <article key={p.id}>
              <div>
                <Link href={`/partner/properties/${p.id}`}>
                  <strong>{p.name}</strong>
                </Link>
                <p>
                  {p.code} ·{" "}
                  {[p.locality, p.city].filter(Boolean).join(", ") ||
                    "Add location"}
                </p>
              </div>
              <span>{p.publicListing?.listingStatus ?? "No listing"}</span>
            </article>
          ))}
          {!org.properties.length && (
            <p>Add your first PG property to begin.</p>
          )}
        </section>
      </div>
    );
  if (section === "listings")
    return (
      <div className="partner-page">
        {heading(
          "Public discovery",
          "Public Listings",
          "Prepare and publish listings for your own PG properties. Published listings remain public only while your subscription is eligible.",
        )}
        {listingOnly && actor.role === "OWNER" && (
          <div className="partner-actions">
            <Link className="button" href="/partner/properties/new">
              Add PG property
            </Link>
            <Link className="text-link" href="/partner/enquiries">
              View enquiries
            </Link>
          </div>
        )}
        <section className="partner-card partner-list">
          {org.properties.map((p) => (
            <article key={p.id}>
              <div>
                <Link href={`/partner/properties/${p.id}#listing`}>
                  <strong>{p.name}</strong>
                </Link>
                <p>
                  {p.publicListing
                    ? `/pg/${p.publicListing.slug}`
                    : "Create a listing"}
                </p>
              </div>
              <span>{p.publicListing?.listingStatus ?? "No listing"}</span>
            </article>
          ))}
          {!org.properties.length && (
            <p>
              No properties yet.{" "}
              <Link href="/partner/properties/new">Add one</Link>.
            </p>
          )}
        </section>
      </div>
    );
  if (section === "residents") {
    const management = await partnerManagementOverview();
    return (
      <div className="partner-page">
        {heading(
          "Management system",
          "Residents",
          "Resident accounts and stays across only your organization’s PG properties. Property Admins handle invitations, bookings and check-ins; residents use the APNASTAY tenant portal.",
        )}
        {management.properties.map((property) => (
          <section className="partner-card" key={property.id}>
            <div className="partner-heading">
              <div>
                <h2>{property.name}</h2>
                <p>
                  {property.tenancies.length} of{" "}
                  {property.subscriptionTenantLimit} licensed resident slots
                </p>
              </div>
              <span className="partner-owner-lock">{property.code}</span>
            </div>
            <div className="partner-list">
              {property.tenancies.map((stay) => {
                const assignment = stay.bedAssignments[0];
                return (
                  <article key={stay.id}>
                    <div>
                      <strong>{stay.tenant.user.name}</strong>
                      <p>
                        {stay.tenant.user.email} ·{" "}
                        {assignment
                          ? `${assignment.bed.room.name} / ${assignment.bed.bedCode}`
                          : "Bed not assigned"}
                      </p>
                    </div>
                    <span>{stay.lifecycle.replaceAll("_", " ")}</span>
                  </article>
                );
              })}
              {!property.tenancies.length && <p>No current residents.</p>}
            </div>
          </section>
        ))}
        {!management.properties.length && (
          <section className="partner-card">
            <p>Create a property before onboarding residents.</p>
          </section>
        )}
      </div>
    );
  }
  if (section === "operations") {
    const management = await partnerManagementOverview();
    return (
      <div className="partner-page">
        {heading(
          "Management system",
          "Operations overview",
          "A property-scoped view of the same operating system your admins and residents use—bookings, finance records, requests, notices and documents—without exposing APNASTAY’s portfolio.",
        )}
        <div className="partner-operations-grid">
          {management.properties.map((property) => (
            <section className="partner-card" key={property.id}>
              <div className="partner-heading">
                <div>
                  <p className="eyebrow">{property.code}</p>
                  <h2>{property.name}</h2>
                </div>
                <span>{property._count.admins} admins</span>
              </div>
              <dl className="partner-facts">
                <div>
                  <dt>Residents</dt>
                  <dd>
                    {property.tenancies.length} /{" "}
                    {property.subscriptionTenantLimit}
                  </dd>
                </div>
                <div>
                  <dt>Bookings</dt>
                  <dd>{property._count.bookings}</dd>
                </div>
                <div>
                  <dt>Invoices</dt>
                  <dd>{property._count.invoices}</dd>
                </div>
                <div>
                  <dt>Payments</dt>
                  <dd>{property._count.payments}</dd>
                </div>
                <div>
                  <dt>Expenses</dt>
                  <dd>{property._count.expenses}</dd>
                </div>
                <div>
                  <dt>Open requests</dt>
                  <dd>{property._count.operationalRequests}</dd>
                </div>
                <div>
                  <dt>Notices</dt>
                  <dd>{property._count.notices}</dd>
                </div>
                <div>
                  <dt>Documents</dt>
                  <dd>{property._count.documents}</dd>
                </div>
              </dl>
              <div className="partner-actions">
                <Link href={`/partner/properties/${property.id}`}>
                  Property controls →
                </Link>
                <Link href="/partner/admins">Manage admin access →</Link>
              </div>
            </section>
          ))}
        </div>
        {!management.properties.length && (
          <section className="partner-card">
            <p>Create a property to start its management workspace.</p>
          </section>
        )}
      </div>
    );
  }
  if (section === "subscription") {
    const plans = await availablePartnerPlans();
    const status = effectiveSubscriptionStatus(sub);
    return (
      <div className="partner-page">
        {heading(
          "Partnership plan",
          "Subscription",
          "Choose a plan for public PG listings. Payment integration is pending; selection does not charge you.",
        )}
        <section className="partner-card">
          <h2>Current subscription</h2>
          <dl className="partner-facts">
            <div>
              <dt>Plan</dt>
              <dd>{sub?.plan.name ?? "None"}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{status.replaceAll("_", " ")}</dd>
            </div>
            <div>
              <dt>Payment / activation</dt>
              <dd>
                {sub?.paymentState === "MANUALLY_ACTIVATED"
                  ? "Manually activated; no gateway payment recorded"
                  : "Pending; no gateway payment recorded"}
              </dd>
            </div>
            <div>
              <dt>Properties / published listings</dt>
              <dd>
                {org.properties.length} properties · {published} published
              </dd>
            </div>
            <div>
              <dt>Period end</dt>
              <dd>
                {sub?.currentPeriodEnd?.toLocaleDateString("en-IN") ??
                  "Not active"}
              </dd>
            </div>
            <div>
              <dt>Requested change</dt>
              <dd>{sub?.requestedPlan?.name ?? "None"}</dd>
            </div>
          </dl>
          {actor.role === "OWNER" &&
            status === "ACTIVE" &&
            sub &&
            !sub.cancelAtPeriodEnd && (
              <PartnerAction
                endpoint="/api/partner/subscription"
                body={{ action: "cancel-renewal" }}
                confirm="End this subscription at the current period end? Your listing access remains until then."
              >
                End at period end
              </PartnerAction>
            )}
          {sub?.cancelAtPeriodEnd && (
            <p>
              {status === "ACTIVE"
                ? "Your subscription is set to end at the current period end."
                : "The subscription period has ended; published listing records are hidden from discovery."}
            </p>
          )}
        </section>
        <section className="partner-plan-grid">
          {plans.map((plan) => (
            <article className="partner-card" key={plan.id}>
              <p className="eyebrow">{plan.billingInterval.toLowerCase()}</p>
              <h2>{plan.name}</h2>
              <p>{plan.description}</p>
              <strong className="partner-price">
                {formatMoney({ paise: plan.pricePaise, currency: "INR" })}
              </strong>
              <p>
                Organization fee per {plan.billingInterval.toLowerCase()} · plus{" "}
                {formatMoney({
                  paise: plan.propertyBasePricePaise,
                  currency: "INR",
                })}{" "}
                per PG property. Includes {plan.includedTenantsPerProperty}{" "}
                {listingOnly ? "listed beds" : "tenants"} per property, then{" "}
                {formatMoney({
                  paise: plan.additionalTenantPricePaise,
                  currency: "INR",
                })}{" "}
                per additional {listingOnly ? "listed bed" : "tenant slot"}.
              </p>
              {org.properties.length > 0 && (
                <div className="partner-plan-estimate">
                  <span>Your current portfolio estimate</span>
                  <strong>
                    {formatMoney({
                      paise:
                        plan.pricePaise +
                        org.properties.reduce((total, property) => {
                          const additional = Math.max(
                            0,
                            property.subscriptionTenantLimit -
                              plan.includedTenantsPerProperty,
                          );
                          return (
                            total +
                            plan.propertyBasePricePaise +
                            BigInt(additional) * plan.additionalTenantPricePaise
                          );
                        }, 0n),
                      currency: "INR",
                    })}
                  </strong>
                  <small>
                    {org.properties
                      .map(
                        (property) =>
                          `${property.name}: ${property.subscriptionTenantLimit} ${listingOnly ? "listed beds" : "tenants"}`,
                      )
                      .join(" · ")}
                  </small>
                </div>
              )}
              {sub?.planId === plan.id &&
              !sub.requestedPlanId &&
              status !== "EXPIRED" &&
              status !== "CANCELLED" ? (
                <span>Current selection</span>
              ) : actor.role === "OWNER" ? (
                <PartnerAction
                  endpoint="/api/partner/subscription"
                  body={{ action: "select", planId: plan.id }}
                >
                  {sub ? "Request this plan" : "Select plan"}
                </PartnerAction>
              ) : (
                <span>Only the organization owner can select a plan.</span>
              )}
            </article>
          ))}
        </section>
        {sub && (
          <section className="partner-card">
            <h2>History</h2>
            <div className="partner-list">
              {sub.events.map((event) => (
                <article key={event.id}>
                  <div>
                    <strong>{event.type.replaceAll("_", " ")}</strong>
                    <p>
                      {event.source.replaceAll("_", " ")} ·{" "}
                      {event.note ?? "No payment recorded by this event"}
                    </p>
                  </div>
                  <time>{event.createdAt.toLocaleDateString("en-IN")}</time>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }
  if (section === "organization")
    return (
      <div className="partner-page">
        {heading(
          "Business profile",
          "Organization",
          "Update contact and billing details for your Partner business.",
        )}
        <section className="partner-card">
          <p>Status: {org.status}</p>
          {actor.role === "OWNER" ? (
            <OrganizationForm
              organization={{
                brandName: org.brandName,
                legalName: org.legalName,
                businessEmail: org.businessEmail,
                billingEmail: org.billingEmail,
                phone: org.phone,
                addressLine1: org.addressLine1,
                addressLine2: org.addressLine2,
                city: org.city,
                state: org.state,
                postalCode: org.postalCode,
                authorizedRepresentative: org.authorizedRepresentative,
              }}
            />
          ) : (
            <p>Only the organization owner can edit these details.</p>
          )}
        </section>
      </div>
    );
  if (section === "admins")
    return (
      <div className="partner-page">
        {heading(
          "Property operations",
          "Property Admins",
          "Create one-property admin accounts for your own PGs. They receive the complete operations workspace—tenants, bookings, rent, maintenance, notices and documents—but cannot see APNASTAY-owned or other partner data.",
        )}
        <section className="partner-card">
          <div className="partner-heading">
            <div>
              <h2>Admin access by property</h2>
              <p>
                Every assignment is scoped to exactly one property. Owner layout
                and pricing controls stay locked.
              </p>
            </div>
            <span className="partner-owner-lock">Strict property scope</span>
          </div>
          <div className="partner-list">
            {org.properties.flatMap((property) =>
              property.admins.map((assignment) => {
                const invitation = assignment.user.invitations[0];
                const invitationState = invitation?.consumedAt
                  ? "Activated"
                  : invitation?.revokedAt
                    ? "Revoked"
                    : invitation && invitation.expiresAt < new Date()
                      ? "Expired"
                      : invitation
                        ? "Pending"
                        : "No invitation";
                return (
                  <article key={assignment.id}>
                    <div>
                      <strong>{assignment.user.name}</strong>
                      <p>
                        {assignment.user.email} · {property.name} ·{" "}
                        {invitationState}
                      </p>
                    </div>
                    <span>{assignment.user.status}</span>
                  </article>
                );
              }),
            )}
            {!org.properties.some((property) => property.admins.length) && (
              <p>No Property Admins have been invited yet.</p>
            )}
          </div>
        </section>
        {actor.role === "OWNER" && (
          <section className="partner-card">
            <h2>Invite a Property Admin</h2>
            <p>
              After activation, this person can invite tenants into the selected
              PG and run its complete management workflow.
            </p>
            {org.properties.length ? (
              <MutationForm
                endpoint="/api/partner/admins"
                submit="Send Property Admin invitation"
                fields={[
                  { name: "name", label: "Full name", required: true },
                  {
                    name: "email",
                    label: "Work email",
                    type: "email",
                    required: true,
                  },
                  {
                    name: "propertyId",
                    label: "Assigned PG property",
                    type: "select",
                    required: true,
                    options: org.properties.map((property) => ({
                      value: property.id,
                      label: property.name,
                    })),
                  },
                ]}
              />
            ) : (
              <p className="partner-alert">
                Create a property and its owner-controlled layout before adding
                an admin.
              </p>
            )}
          </section>
        )}
      </div>
    );
  if (section === "team")
    return (
      <div className="partner-page">
        {heading(
          "People",
          "Team",
          "Invite organization admins to manage your PG listings. Invitations grant no internal APNASTAY role.",
        )}
        <section className="partner-card">
          <h2>Members</h2>
          <div className="partner-list">
            {org.memberships.map((member) => (
              <article key={member.id}>
                <div>
                  <strong>{member.user.name}</strong>
                  <p>
                    {member.user.email} · {member.role.replaceAll("_", " ")} ·{" "}
                    {member.user.status}
                  </p>
                </div>
                {actor.role === "OWNER" && member.role !== "OWNER" && (
                  <div className="partner-actions">
                    {member.user.status === "INVITED" && (
                      <PartnerAction
                        endpoint={`/api/partner/team/${member.id}`}
                      >
                        Resend invitation
                      </PartnerAction>
                    )}
                    <PartnerAction
                      endpoint={`/api/partner/team/${member.id}`}
                      method="DELETE"
                      confirm="Remove this member from your organization?"
                    >
                      Remove
                    </PartnerAction>
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
        {actor.role === "OWNER" && (
          <section className="partner-card">
            <h2>Invite team member</h2>
            <MutationForm
              endpoint="/api/partner/team"
              submit="Send invitation"
              fields={[
                { name: "name", label: "Full name", required: true },
                {
                  name: "email",
                  label: "Email",
                  type: "email",
                  required: true,
                },
              ]}
            />
          </section>
        )}
      </div>
    );
  return (
    <div className="partner-page">
      {heading("Account", "Settings", "Your account and organization access.")}
      <section className="partner-card">
        <h2>Signed-in account</h2>
        <p>
          {account.email} ·{" "}
          {account.emailVerified ? "Verified email" : "Verification pending"}
        </p>
        <p>
          {actor.role.replaceAll("_", " ")} for {org.brandName || org.legalName}
        </p>
        <MutationForm
          endpoint="/api/partner/settings"
          submit="Save account name"
          fields={[
            {
              name: "name",
              label: "Your name",
              required: true,
              value: account.name,
            },
          ]}
        />
        <p>
          Organization access is verified from your current membership on each
          action.
        </p>
        <Link className="text-link" href="/partner/organization">
          Manage organization details →
        </Link>
      </section>
    </div>
  );
}
