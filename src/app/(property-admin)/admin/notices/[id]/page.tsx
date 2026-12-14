import { requirePortal } from "@/server/authorization/guards";
import { getNotice, getWorkflowOptions } from "@/server/repositories/workflows";
import { PageHeader, Status } from "@/frontend/components/admin/ui";
import { NoticeForm, WorkflowForm } from "@/frontend/components/operations/ui";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePortal("admin");
  const n = await getNotice((await params).id);
  return (
    <>
      <PageHeader
        title={n.title}
        description={"Audience: " + n.audience.replaceAll("_", " ")}
      />
      <section className="admin-panel">
        <div className="admin-actions">
          <Status value={n.displayStatus} />
          <Status value={n.priority} />
        </div>
        <p className="operation-text">{n.body}</p>
        {n.status === "DRAFT" && (
          <>
            <details className="admin-details">
              <summary>Edit draft</summary>
              <NoticeForm
                key={n.version}
                row={n}
                options={await getWorkflowOptions()}
              />
            </details>
            <p className="admin-help">
              Publishing snapshots the active residents in this audience. In-app
              availability does not mean they have read it.
            </p>
            <WorkflowForm
              fixed={{ action: "notice.publish", id: n.id, version: n.version }}
              submit="Publish notice"
            />
          </>
        )}
        {n.status !== "ARCHIVED" && (
          <details className="admin-details">
            <summary>Archive notice</summary>
            <WorkflowForm
              fixed={{ action: "notice.archive", id: n.id, version: n.version }}
              submit="Archive notice"
            />
          </details>
        )}
      </section>
      <section className="admin-panel">
        <h2>Publication recipients ({n._count.recipients})</h2>
        <p className="admin-help">
          Showing up to 100 recipients. Read and acknowledgement state is
          recorded individually.
        </p>
        {n.recipients.map((r) => (
          <p key={r.tenantId}>
            {r.tenant.user.name} · {r.readAt ? "Read" : "Unread"}
            {n.acknowledgementRequired
              ? r.acknowledgedAt
                ? " · Acknowledged"
                : " · Awaiting acknowledgement"
              : ""}
          </p>
        ))}
        {!n.recipients.length && <p>No recipients recorded yet.</p>}
      </section>
    </>
  );
}
