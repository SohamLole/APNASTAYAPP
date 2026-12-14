import Link from "next/link";
import {
  BusinessHeader,
  Status,
  TimeStamp,
  label,
} from "@/frontend/components/super-admin/ui";
import { SuperAdminAction } from "@/frontend/components/super-admin/forms";
import { getSuperAdminAdmin } from "@/server/repositories/super-admin";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const admin = await getSuperAdminAdmin((await params).id);
  return (
    <div className="sa-page narrow">
      <BusinessHeader
        eyebrow="Property Admin"
        title={admin.name}
        description="Account, invitation, and single-property assignment details."
      />
      <section className="sa-panel">
        <div className="sa-section-heading">
          <div>
            <h2>{admin.assignment?.property.name}</h2>
            <p>{admin.assignment?.property.code}</p>
          </div>
          <Status
            tone={
              admin.status === "ENABLED"
                ? "good"
                : admin.status === "SUSPENDED"
                  ? "bad"
                  : "warn"
            }
          >
            {label(admin.status)}
          </Status>
        </div>
        <dl className="sa-details">
          <div>
            <dt>Email</dt>
            <dd>{admin.email}</dd>
          </div>
          <div>
            <dt>Email verification</dt>
            <dd>
              {admin.emailVerified
                ? "Verified through activation"
                : "Not verified"}
            </dd>
          </div>
          <div>
            <dt>Assigned since</dt>
            <dd>
              {admin.assignment && (
                <TimeStamp value={admin.assignment.createdAt} />
              )}
            </dd>
          </div>
        </dl>
        <div className="sa-actions">
          <Link
            className="sa-button primary"
            href={`/super-admin/properties/${admin.assignment?.property.id}/dashboard`}
          >
            View dashboard · read only
          </Link>
          {admin.status !== "SUSPENDED" && (
            <SuperAdminAction
              endpoint={`/api/super-admin/admins/${admin.id}`}
              body={{ action: "suspend" }}
              tone="danger"
              confirm="Suspend this Property Admin and end active sessions?"
            >
              Suspend account
            </SuperAdminAction>
          )}
        </div>
      </section>
      <section className="sa-panel">
        <div className="sa-section-heading">
          <h2>Invitation history</h2>
          <span>{admin.invitations.length} records</span>
        </div>
        {admin.invitations.map((invite) => {
          const active = !invite.consumedAt && !invite.revokedAt;
          return (
            <article className="sa-invitation" key={invite.id}>
              <div>
                <strong>
                  {invite.consumedAt
                    ? "Activated"
                    : invite.revokedAt
                      ? "Cancelled"
                      : invite.expiresAt < new Date()
                        ? "Expired"
                        : "Pending activation"}
                </strong>
                <small>
                  Issued <TimeStamp value={invite.createdAt} /> · expires{" "}
                  <TimeStamp value={invite.expiresAt} />
                </small>
              </div>
              {active && (
                <div className="sa-actions">
                  <SuperAdminAction
                    endpoint={`/api/invitations/${invite.id}/reissue`}
                  >
                    Resend safely
                  </SuperAdminAction>
                  <SuperAdminAction
                    endpoint={`/api/super-admin/invitations/${invite.id}`}
                    body={{ action: "cancel" }}
                    tone="danger"
                    confirm="Cancel this invitation?"
                  >
                    Cancel
                  </SuperAdminAction>
                </div>
              )}
            </article>
          );
        })}
      </section>
      <p className="sa-note">
        Assignment changes are not silently performed. Reassignment requires a
        later explicit, audited workflow design.
      </p>
    </div>
  );
}
