import { notFound } from "next/navigation";
import { requirePortal } from "@/server/authorization/guards";
import { getAdminTenant } from "@/server/repositories/admin";
import { AccessError } from "@/server/security/errors";
import { businessToday, label } from "@/domain/admin/domain";
import { PageHeader, Day, Status } from "@/frontend/components/admin/ui";
import { MutationForm } from "@/frontend/components/admin/mutation-form";
import { DocumentsSection } from "@/frontend/components/documents/section";
import { AdmissionRecord } from "@/frontend/components/admission/record";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePortal("admin");
  const tenant = await getAdminTenant((await params).id).catch((e) => {
    if (e instanceof AccessError && e.status === 404) notFound();
    throw e;
  });
  return (
    <>
      <PageHeader
        title={tenant.user.name}
        description="Resident profile and property stay history."
        action={{ href: "/admin/tenants", label: "All tenants" }}
      />
      <div className="admin-profile-grid">
        <section className="admin-panel">
          <h2>Resident & account</h2>
          <Status value={tenant.user.status} />
          <dl className="admin-definition">
            <dt>Email</dt>
            <dd>{tenant.user.email}</dd>
            <dt>Mobile</dt>
            <dd>{tenant.phone ?? "Not provided"}</dd>
            <dt>Email verification</dt>
            <dd>{tenant.user.emailVerified ? "Verified" : "Pending"}</dd>
          </dl>
          <h3>Identity verification</h3>
          {tenant.identityVerifications.length ? (
            tenant.identityVerifications.map((v, i) => (
              <p key={i}>
                {label(v.method)} · <Status value={v.status} />
                {v.identifierLast4 && ` · ending ${v.identifierLast4}`}
                <small>
                  Source: {label(v.provider ?? v.method)} · Assurance:{" "}
                  {label(v.assurance)}
                  {v.verifiedAt ? (
                    <>
                      {" "}
                      · Verified <Day value={v.verifiedAt} />
                    </>
                  ) : null}
                </small>
              </p>
            ))
          ) : (
            <p className="admin-help">
              Pending · No identity verification recorded.
            </p>
          )}
          {tenant.user.invitations.map((i) => (
            <div className="invitation-record" key={i.id}>
              <h3>Invitation</h3>
              <Status
                value={
                  i.consumedAt
                    ? "COMPLETED"
                    : i.revokedAt
                      ? "CANCELLED"
                      : i.expiresAt < new Date()
                        ? "EXPIRED"
                        : "INVITED"
                }
              />
              {!i.consumedAt && (
                <div className="admin-actions">
                  <MutationForm
                    submit="Resend invitation"
                    endpoint={`/api/invitations/${i.id}/reissue`}
                  />
                  {!i.revokedAt && (
                    <MutationForm
                      submit="Cancel invitation"
                      fixed={{ action: "invitation.cancel", id: i.id }}
                    />
                  )}
                </div>
              )}
            </div>
          ))}
        </section>
        <div>
          {tenant.tenancies.map((t) => (
            <section className="admin-panel" key={t.id}>
              <div className="section-heading">
                <h2>Stay details</h2>
                <Status value={t.lifecycle} />
              </div>
              <dl className="admin-definition">
                <dt>Planned check-in</dt>
                <dd>
                  <Day value={t.expectedCheckIn} />
                </dd>
                <dt>Checked in</dt>
                <dd>
                  <Day value={t.actualCheckInDate} />
                </dd>
                <dt>Expected checkout</dt>
                <dd>
                  <Day value={t.expectedCheckoutDate} />
                </dd>
                <dt>Actual checkout</dt>
                <dd>
                  <Day value={t.actualCheckoutDate} />
                </dd>
                <dt>Booking</dt>
                <dd>
                  {t.booking ? (
                    <>
                      <Status value={t.booking.status} /> ·{" "}
                      <Day value={t.booking.plannedCheckIn} />
                    </>
                  ) : (
                    "No booking recorded"
                  )}
                </dd>
              </dl>
              <h3>Bed assignment history</h3>
              <AdmissionRecord tenancyId={t.id} />
              <DocumentsSection
                context={{ tenancyId: t.id }}
                category="TENANCY_AGREEMENT"
              />
              {t.bedAssignments.length ? (
                t.bedAssignments.map((a) => (
                  <div className="assignment-history" key={a.id}>
                    <strong>
                      {a.bed.room.floor.building.name} · Room {a.bed.room.name}{" "}
                      / {a.bed.bedCode}
                    </strong>
                    <span>
                      <Day value={a.startsOn} /> —{" "}
                      {a.endsOn ? (
                        <Day value={a.endsOn} />
                      ) : (
                        "Current assignment"
                      )}
                    </span>
                  </div>
                ))
              ) : (
                <p className="admin-help">No bed assigned yet.</p>
              )}
              {t.startedAt && !t.endedAt && (
                <details className="admin-details">
                  <summary>Complete checkout</summary>
                  <p className="admin-help">
                    This ends the stay and releases the bed. Deposit settlement
                    and final billing will be handled separately.
                  </p>
                  <MutationForm
                    submit="Complete checkout"
                    fixed={{ action: "tenancy.checkout", id: t.id }}
                    fields={[
                      {
                        name: "date",
                        label: "Actual checkout date",
                        type: "date",
                        required: true,
                        value: businessToday(),
                      },
                    ]}
                  />
                </details>
              )}
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
