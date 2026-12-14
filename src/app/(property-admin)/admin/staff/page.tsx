import Link from "next/link";
import { requirePortal } from "@/server/authorization/guards";
import { getStaff, type Params } from "@/server/repositories/workflows";
import { staffRoles } from "@/domain/operations/domain";
import { PageHeader, Status, Empty } from "@/frontend/components/admin/ui";
import { Pages } from "@/frontend/components/operations/ui";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  await requirePortal("admin");
  const p = await searchParams,
    d = await getStaff(p);
  return (
    <>
      <PageHeader
        title="Staff"
        description="Your property team, contact details and current responsibilities."
        action={{ href: "/admin/staff/new", label: "Add staff" }}
      />
      <section className="admin-panel">
        <form className="admin-toolbar" role="search">
          <label>
            Search staff
            <input name="q" defaultValue={d.q} />
          </label>
          <label>
            Role
            <select name="role" defaultValue={d.role}>
              <option value="">All roles</option>
              {staffRoles.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <label>
            Employment status
            <select name="status" defaultValue={d.status}>
              <option value="all">All statuses</option>
              {["ACTIVE", "INACTIVE", "LEFT"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <button className="admin-button">Apply filters</button>
        </form>
        {d.rows.length ? (
          <div className="operation-cards">
            {d.rows.map((s) => (
              <article key={s.id}>
                <Status value={s.employmentStatus} />
                <h2>
                  <Link href={`/admin/staff/${s.id}`}>{s.name}</Link>
                </h2>
                <p>{s.roleLabel}</p>
                <p>{s.phone ?? "No phone recorded"}</p>
                <p>{s._count.assignments} open assigned tasks</p>
              </article>
            ))}
          </div>
        ) : (
          <Empty title="No staff in this view.">
            Add your first staff member or adjust the filters.
          </Empty>
        )}
        <Pages count={d.count} page={d.page} p={p} />
      </section>
    </>
  );
}
