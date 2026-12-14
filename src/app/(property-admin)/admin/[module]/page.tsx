import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePortal } from "@/server/authorization/guards";
import {
  getRequests,
  getWorkflowOptions,
  type Params,
} from "@/server/repositories/workflows";
import {
  operationPaths,
  operationNames,
  type Kind,
} from "@/domain/operations/domain";
import { PageHeader, Empty, Status } from "@/frontend/components/admin/ui";
import {
  ListFilters,
  Pages,
  Schedule,
} from "@/frontend/components/operations/ui";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ module: string }>;
  searchParams: Promise<Params>;
}) {
  await requirePortal("admin");
  const { module } = await params,
    kind = (Object.keys(operationPaths) as Kind[]).find(
      (k) => operationPaths[k] === module,
    );
  if (!kind) notFound();
  const p = await searchParams,
    [data, o] = await Promise.all([getRequests(kind, p), getWorkflowOptions()]);
  return (
    <>
      <PageHeader
        title={operationNames[kind]}
        description={
          kind === "MAINTENANCE"
            ? "Repairs, visits and the work that keeps your property running."
            : kind === "COMPLAINT"
              ? "Private review and responses for resident concerns."
              : "Review and process resident and property requests."
        }
        action={{ href: `/admin/${module}/new`, label: "Create request" }}
      />
      {kind === "COMPLAINT" && (
        <p className="operation-privacy">
          Complaint details and internal notes are restricted to this
          property&apos;s Admin. Staff assignments do not grant access.
        </p>
      )}
      <section className="admin-panel">
        <ListFilters kind={kind} o={o} p={p} />
        {data.rows.length ? (
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">Issue</th>
                <th scope="col">Status</th>
                <th scope="col">Priority</th>
                <th scope="col">
                  {kind === "MAINTENANCE" ? "Location / visit" : "Requester"}
                </th>
                <th scope="col">Assigned to</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id}>
                  <td data-label="Issue">
                    <Link
                      className="table-primary"
                      href={`/admin/${module}/${r.id}`}
                    >
                      {r.title}
                    </Link>
                    <small>{r.category.replaceAll("_", " ")}</small>
                  </td>
                  <td data-label="Status">
                    <Status value={r.status} />
                  </td>
                  <td data-label="Priority">
                    <Status value={r.priority} />
                  </td>
                  <td
                    data-label={
                      kind === "MAINTENANCE" ? "Location / visit" : "Requester"
                    }
                  >
                    {kind === "MAINTENANCE" ? (
                      <>
                        {[
                          r.maintenance?.building?.name,
                          r.maintenance?.floor?.name,
                          r.maintenance?.room?.name,
                          r.maintenance?.bed?.bedCode,
                        ]
                          .filter(Boolean)
                          .join(" / ") || "Whole property"}
                        <small>
                          <Schedule
                            date={r.maintenance?.scheduledAt ?? null}
                            zone={o.timeZone}
                          />
                        </small>
                      </>
                    ) : (
                      (r.tenancy?.tenant.user.name ??
                      r.reportedStaff?.name ??
                      "Property Admin")
                    )}
                  </td>
                  <td data-label="Assigned to">
                    {r.assignedStaff?.name ?? "Unassigned"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty
            title={
              kind === "MAINTENANCE"
                ? "No maintenance issues in this view."
                : kind === "COMPLAINT"
                  ? "No complaints in this view."
                  : "No pending requests in this view."
            }
          >
            Adjust filters or create a request when help is needed.
          </Empty>
        )}
        <Pages count={data.count} page={data.page} p={p} />
      </section>
    </>
  );
}
