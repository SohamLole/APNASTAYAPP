import Link from "next/link";
import { Status } from "@/frontend/components/admin/ui";
import {
  MutationForm,
  type Field,
} from "@/frontend/components/admin/mutation-form";
import { label } from "@/domain/admin/domain";
import {
  categories,
  priorities,
  staffRoles,
  operationPaths,
  transitions,
  inactive,
  type Kind,
} from "@/domain/operations/domain";
import type {
  getWorkflowOptions,
  getRequest,
  getStaffMember,
  getNotice,
  Params,
} from "@/server/repositories/workflows";
import { timeLabel, localDateTimeValue } from "@/domain/operations/time";
type Options = Awaited<ReturnType<typeof getWorkflowOptions>>;
export const selectOptions = (values: readonly string[]) =>
  values.map((value) => ({ value, label: label(value) }));
const refs = (rows: { id: string; name: string }[]) =>
  rows.map((r) => ({ value: r.id, label: r.name }));
export function WorkflowForm(props: React.ComponentProps<typeof MutationForm>) {
  return <MutationForm {...props} endpoint="/api/admin/workflows" idempotent />;
}
export function OperationCreate({
  kind,
  options: o,
}: {
  kind: Kind;
  options: Options;
}) {
  const fields: Field[] = [
    { name: "title", label: "Title", required: true, maxLength: 160 },
    {
      name: "category",
      label: kind === "REQUEST" ? "Request type" : "Category",
      type: "select",
      required: true,
      options: selectOptions(categories[kind]),
    },
    {
      name: "priority",
      label: "Priority",
      type: "select",
      required: true,
      value: "NORMAL",
      options: selectOptions(priorities),
    },
    {
      name: "tenancyId",
      label: "Resident requesting help (optional)",
      type: "select",
      options: refs(o.stays),
    },
    {
      name: "reportedStaffId",
      label: "Staff requesting help (optional)",
      type: "select",
      options: refs(o.staff),
      hint: "Choose a resident or a staff requester, or leave both empty for a property issue.",
    },
    {
      name: "description",
      label: "Description",
      required: true,
      multiline: true,
      maxLength: 4000,
    },
    ...(kind === "MAINTENANCE"
      ? [
          {
            name: "buildingId",
            label: "Building",
            type: "select" as const,
            options: refs(o.buildings),
          },
          {
            name: "floorId",
            label: "Floor",
            type: "select" as const,
            options: refs(o.floors),
          },
          {
            name: "roomId",
            label: "Room",
            type: "select" as const,
            options: refs(o.rooms),
          },
          {
            name: "bedId",
            label: "Bed",
            type: "select" as const,
            options: refs(o.beds),
            hint: "Choose the most specific location needed. Parent locations are checked automatically.",
          },
        ]
      : []),
  ];
  return (
    <WorkflowForm
      fixed={{ action: "request.create", kind }}
      fields={fields}
      submit="Create request"
      redirect={`/admin/${operationPaths[kind]}/:id`}
    />
  );
}
export function OperationActions({
  row: r,
  options: o,
}: {
  row: Awaited<ReturnType<typeof getRequest>>;
  options: Options;
}) {
  const fixed = { id: r.id, version: r.version },
    complete = inactive.includes(r.status);
  return (
    <section className="admin-panel">
      <h2>
        Update this{" "}
        {r.kind === "COMPLAINT"
          ? "complaint"
          : r.kind === "REQUEST"
            ? "request"
            : "issue"}
      </h2>
      {transitions[r.kind][r.status].length > 0 && (
        <WorkflowForm
          key={"state" + r.version}
          fixed={{ ...fixed, action: "request.transition" }}
          submit="Update status"
          fields={[
            {
              name: "status",
              label: "Next status",
              type: "select",
              required: true,
              options: selectOptions(transitions[r.kind][r.status]),
            },
            {
              name: "reason",
              label: "Resolution / reason",
              multiline: true,
              maxLength: 2000,
              hint: "Required when resolving, completing, rejecting or cancelling. This response is visible to the associated resident.",
            },
          ]}
        />
      )}
      {!complete && (
        <details className="admin-details">
          <summary>Assignment and priority</summary>
          <WorkflowForm
            key={"assign" + r.version}
            fixed={{ ...fixed, action: "request.assign" }}
            nullable={["staffId"]}
            fields={[
              {
                name: "staffId",
                label: "Assigned staff",
                type: "select",
                value: r.assignedStaff?.id,
                options: refs(o.staff),
              },
            ]}
            submit="Save assignment"
          />
          <WorkflowForm
            key={"priority" + r.version}
            fixed={{ ...fixed, action: "request.priority" }}
            fields={[
              {
                name: "priority",
                label: "Priority",
                type: "select",
                required: true,
                value: r.priority,
                options: selectOptions(priorities),
              },
            ]}
            submit="Save priority"
          />
        </details>
      )}
      {r.maintenance && !complete && (
        <details className="admin-details">
          <summary>Schedule maintenance</summary>
          <p className="admin-help">Property timezone: {o.timeZone}</p>
          <WorkflowForm
            key={"schedule" + r.version}
            fixed={{ ...fixed, action: "request.schedule" }}
            timeZone={o.timeZone}
            fields={[
              {
                name: "scheduledAt",
                label: "Visit date and time",
                dateTime: true,
                required: true,
              },
            ]}
            submit="Save schedule"
          />
        </details>
      )}
      {r.maintenance?.bedId && (!complete || r.maintenance.bedBlocked) && (
        <details className="admin-details">
          <summary>
            {r.maintenance.bedBlocked
              ? "Restore bed availability"
              : "Block bed for maintenance"}
          </summary>
          <p className="admin-help">
            Only a vacant bed can be blocked. Restoring availability is a
            separate action after work is complete.
          </p>
          <WorkflowForm
            key={"bed" + r.version}
            fixed={{
              ...fixed,
              action: "request.bed",
              blocked: !r.maintenance.bedBlocked,
            }}
            fields={[
              {
                name: "reason",
                label: "Availability reason",
                required: true,
                maxLength: 500,
              },
            ]}
            submit={r.maintenance.bedBlocked ? "Restore bed" : "Block bed"}
          />
        </details>
      )}
      <details className="admin-details" open>
        <summary>Add an update</summary>
        <WorkflowForm
          key={"comment" + r.version}
          fixed={{ ...fixed, action: "request.comment" }}
          fields={[
            {
              name: "visibility",
              label: "Visibility",
              type: "select",
              required: true,
              value: "INTERNAL_ONLY",
              options: [
                { value: "INTERNAL_ONLY", label: "Internal only" },
                { value: "TENANT_VISIBLE", label: "Tenant visible" },
              ],
            },
            {
              name: "body",
              label: "Message",
              required: true,
              multiline: true,
              maxLength: 2000,
            },
          ]}
          submit="Add update"
        />
      </details>
    </section>
  );
}
export function Timeline({
  row,
  page,
}: {
  row: Awaited<ReturnType<typeof getRequest>>;
  page: number;
}) {
  return (
    <section className="admin-panel">
      <h2>Timeline</h2>
      <ol className="operation-timeline">
        {row.events.map((e) => (
          <li key={e.id}>
            <div>
              <strong>{label(e.type)}</strong>
              <Status value={e.visibility} />
            </div>
            <p className="operation-text">{e.body}</p>
            <small>
              {e.actor.name} ·{" "}
              {e.createdAt.toISOString().replace("T", " ").slice(0, 16)} UTC
            </small>
          </li>
        ))}
      </ol>
      <nav aria-label="Timeline pages" className="admin-actions">
        {page > 1 && <Link href={"?events=" + (page - 1)}>Newer updates</Link>}
        {page * 50 < row._count.events && (
          <Link href={"?events=" + (page + 1)}>Older updates</Link>
        )}
      </nav>
    </section>
  );
}
export function ListFilters({
  kind,
  o,
  p,
}: {
  kind?: Kind;
  o?: Options;
  p: Params;
}) {
  const value = (k: string) =>
    typeof p[k] === "string" ? (p[k] as string) : "";
  return (
    <form className="admin-toolbar" role="search">
      <label className="admin-search">
        Search
        <input
          name="q"
          type="search"
          maxLength={120}
          defaultValue={value("q")}
        />
      </label>
      <label>
        Status
        <select name="status" defaultValue={value("status") || "open"}>
          <option value="open">Open / needs attention</option>
          <option value="all">All</option>
          {kind &&
            Object.keys(transitions[kind]).map((v) => (
              <option key={v} value={v}>
                {label(v)}
              </option>
            ))}
        </select>
      </label>
      {kind && (
        <>
          <label>
            Priority
            <select name="priority" defaultValue={value("priority")}>
              <option value="">All priorities</option>
              {priorities.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Category
            <select name="category" defaultValue={value("category")}>
              <option value="">All categories</option>
              {categories[kind].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        </>
      )}
      {o && (
        <label>
          Assigned staff
          <select name="staffId" defaultValue={value("staffId")}>
            <option value="">Any staff</option>
            {o.staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {o && kind === "MAINTENANCE" && (
        <label>
          Building
          <select name="buildingId" defaultValue={value("buildingId")}>
            <option value="">All buildings</option>
            {o.buildings.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Sort
        <select name="sort" defaultValue={value("sort") || "newest"}>
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
        </select>
      </label>
      <button className="admin-button">Apply filters</button>
    </form>
  );
}
export function Pages({
  count,
  page,
  p,
}: {
  count: number;
  page: number;
  p: Params;
}) {
  const href = (n: number) =>
    "?" +
    new URLSearchParams({
      ...Object.fromEntries(
        Object.entries(p).filter(
          (e): e is [string, string] => typeof e[1] === "string",
        ),
      ),
      page: String(n),
    });
  return (
    <nav className="admin-pagination" aria-label="Pagination">
      <span>
        {count} records · Page {page} of {Math.max(1, Math.ceil(count / 30))}
      </span>
      <div className="admin-actions">
        {page > 1 && <Link href={href(page - 1)}>Previous</Link>}
        {page * 30 < count && <Link href={href(page + 1)}>Next</Link>}
      </div>
    </nav>
  );
}
export function StaffForm({
  row: r,
}: {
  row?: Awaited<ReturnType<typeof getStaffMember>>;
}) {
  return (
    <WorkflowForm
      fixed={{
        action: "staff.save",
        ...(r ? { id: r.id, version: r.version } : {}),
      }}
      nullable={["phone", "email", "joinedOn", "leftOn", "notes"]}
      submit={r ? "Save staff" : "Add staff"}
      redirect={r ? undefined : "/admin/staff/:id"}
      fields={[
        {
          name: "name",
          label: "Name",
          required: true,
          maxLength: 160,
          value: r?.name,
        },
        {
          name: "role",
          label: "Staff role",
          type: "select",
          required: true,
          value: r?.role ?? "OTHER",
          options: selectOptions(staffRoles),
        },
        {
          name: "employmentStatus",
          label: "Employment status",
          type: "select",
          required: true,
          value: r?.employmentStatus ?? "ACTIVE",
          options: selectOptions(["ACTIVE", "INACTIVE", "LEFT"]),
        },
        { name: "phone", label: "Phone", type: "tel", value: r?.phone },
        { name: "email", label: "Email", type: "email", value: r?.email },
        {
          name: "joinedOn",
          label: "Joining date",
          type: "date",
          value: r?.joinedOn?.toISOString().slice(0, 10),
        },
        {
          name: "leftOn",
          label: "Leaving date",
          type: "date",
          value: r?.leftOn?.toISOString().slice(0, 10),
        },
        {
          name: "notes",
          label: "Operational notes",
          multiline: true,
          maxLength: 2000,
          value: r?.notes,
        },
      ]}
    />
  );
}
export function NoticeForm({
  row: r,
  options: o,
}: {
  row?: Awaited<ReturnType<typeof getNotice>>;
  options: Options;
}) {
  return (
    <WorkflowForm
      fixed={{
        action: "notice.save",
        ...(r ? { id: r.id, version: r.version } : {}),
      }}
      nullable={["buildingId", "floorId", "roomId", "expiresAt"]}
      timeZone={o.timeZone}
      submit="Save draft"
      redirect={r ? undefined : "/admin/notices/:id"}
      fields={[
        {
          name: "title",
          label: "Title",
          required: true,
          maxLength: 160,
          value: r?.title,
        },
        {
          name: "body",
          label: "Notice body",
          multiline: true,
          required: true,
          maxLength: 4000,
          value: r?.body,
        },
        {
          name: "priority",
          label: "Notice priority",
          type: "select",
          required: true,
          options: selectOptions(["GENERAL", "IMPORTANT", "URGENT"]),
          value: r?.priority ?? "GENERAL",
        },
        {
          name: "audience",
          label: "Audience",
          type: "select",
          required: true,
          options: selectOptions([
            "ALL_ACTIVE_TENANTS",
            "BUILDING",
            "FLOOR",
            "ROOM",
          ]),
          value: r?.audience ?? "ALL_ACTIVE_TENANTS",
        },
        {
          name: "buildingId",
          label: "Audience building",
          type: "select",
          options: refs(o.buildings),
          value: r?.buildingId,
        },
        {
          name: "floorId",
          label: "Audience floor",
          type: "select",
          options: refs(o.floors),
          value: r?.floorId,
        },
        {
          name: "roomId",
          label: "Audience room",
          type: "select",
          options: refs(o.rooms),
          value: r?.roomId,
        },
        {
          name: "expiresAt",
          label: "Expires at (optional)",
          dateTime: true,
          value: r?.expiresAt
            ? localDateTimeValue(r.expiresAt, o.timeZone)
            : undefined,
          hint: "Timezone: " + o.timeZone,
        },
        {
          name: "acknowledgementRequired",
          label: "Acknowledgement required",
          type: "checkbox",
          value: r?.acknowledgementRequired,
        },
      ]}
    />
  );
}
export function Schedule({ date, zone }: { date: Date | null; zone: string }) {
  return <>{date ? timeLabel(date, zone) : "Not scheduled"}</>;
}
