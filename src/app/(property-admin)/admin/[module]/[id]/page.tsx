import { notFound } from "next/navigation";
import { requirePortal } from "@/server/authorization/guards";
import {
  getRequest,
  getWorkflowOptions,
  type Params,
} from "@/server/repositories/workflows";
import { operationPaths, type Kind } from "@/domain/operations/domain";
import { PageHeader, Status } from "@/frontend/components/admin/ui";
import {
  OperationActions,
  Timeline,
  Schedule,
} from "@/frontend/components/operations/ui";
import { DocumentsSection } from "@/frontend/components/documents/section";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ module: string; id: string }>;
  searchParams: Promise<Params>;
}) {
  await requirePortal("admin");
  const { module, id } = await params,
    kind = (Object.keys(operationPaths) as Kind[]).find(
      (k) => operationPaths[k] === module,
    );
  if (!kind) notFound();
  const p = await searchParams,
    eventPage =
      typeof p.events === "string" && /^[1-9]\d{0,3}$/.test(p.events)
        ? Number(p.events)
        : 1;
  const [r, o] = await Promise.all([
    getRequest(id, kind, eventPage),
    getWorkflowOptions(),
  ]);
  return (
    <>
      <PageHeader
        title={r.title}
        description={
          kind === "COMPLAINT"
            ? "Private complaint review"
            : kind === "REQUEST"
              ? "Request review and progress"
              : "Maintenance progress"
        }
      />
      {kind === "COMPLAINT" && (
        <p className="operation-privacy">
          Internal notes remain private. Only explicitly tenant-visible updates
          are included in the resident&apos;s timeline.
        </p>
      )}
      {r.category === "ROOM_CHANGE" && (
        <p className="operation-privacy">
          Approval records permission to proceed. It does not change a bed
          assignment.
        </p>
      )}
      <div className="admin-profile-grid">
        <div>
          <section className="admin-panel">
            <div className="admin-actions">
              <Status value={r.status} />
              <Status value={r.priority} />
            </div>
            <p className="operation-text">{r.description}</p>
            <dl className="admin-definition">
              <dt>Category</dt>
              <dd>{r.category.replaceAll("_", " ")}</dd>
              <dt>Recorded by</dt>
              <dd>{r.creator.name}</dd>
              <dt>Requested by</dt>
              <dd>
                {r.tenancy?.tenant.user.name ??
                  r.reportedStaff?.name ??
                  "Property Admin"}
              </dd>
              <dt>Assigned to</dt>
              <dd>{r.assignedStaff?.name ?? "Unassigned"}</dd>
              {r.maintenance && (
                <>
                  <dt>Location</dt>
                  <dd>
                    {[
                      r.maintenance.building?.name,
                      r.maintenance.floor?.name,
                      r.maintenance.room?.name,
                      r.maintenance.bed?.bedCode,
                    ]
                      .filter(Boolean)
                      .join(" / ") || "Whole property"}
                  </dd>
                  <dt>Visit</dt>
                  <dd>
                    <Schedule
                      date={r.maintenance.scheduledAt}
                      zone={o.timeZone}
                    />{" "}
                    ({o.timeZone})
                  </dd>
                  <dt>Bed availability</dt>
                  <dd>
                    {r.maintenance.bedBlocked
                      ? "Blocked by this issue"
                      : "No block by this issue"}
                  </dd>
                </>
              )}
            </dl>
            {r.resolution && (
              <>
                <h2>Resolution / decision</h2>
                <p className="operation-text">{r.resolution}</p>
              </>
            )}
          </section>
          <OperationActions row={r} options={o} />
        </div>
        <div>
          <Timeline row={r} page={eventPage} />
          <DocumentsSection
            context={{ requestId: id }}
            category={`${kind}_ATTACHMENT`}
          />
        </div>
      </div>
    </>
  );
}
