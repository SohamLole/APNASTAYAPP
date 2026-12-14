import Link from "next/link";
import { requirePortal } from "@/server/authorization/guards";
import { getNotices, type Params } from "@/server/repositories/workflows";
import { PageHeader, Status, Empty } from "@/frontend/components/admin/ui";
import { Pages } from "@/frontend/components/operations/ui";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  await requirePortal("admin");
  const p = await searchParams,
    d = await getNotices(p);
  return (
    <>
      <PageHeader
        title="Notices"
        description="Publish announcements to the residents who need them."
        action={{ href: "/admin/notices/new", label: "Create notice" }}
      />
      <section className="admin-panel">
        <form className="admin-toolbar" role="search">
          <label>
            Search notices
            <input name="q" defaultValue={d.q} />
          </label>
          <label>
            Status
            <select name="status" defaultValue={d.status}>
              <option value="all">All statuses</option>
              {["DRAFT", "PUBLISHED", "EXPIRED", "ARCHIVED"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <button className="admin-button">Apply filters</button>
        </form>
        {d.rows.length ? (
          <div className="operation-cards">
            {d.rows.map((n) => (
              <article key={n.id}>
                <div className="admin-actions">
                  <Status value={n.displayStatus} />
                  <Status value={n.priority} />
                </div>
                <h2>
                  <Link href={`/admin/notices/${n.id}`}>{n.title}</Link>
                </h2>
                <p>{n.audience.replaceAll("_", " ")}</p>
                <p>{n._count.recipients} recipients at publication</p>
              </article>
            ))}
          </div>
        ) : (
          <Empty title="No notices in this view.">
            Create a draft to prepare your next announcement.
          </Empty>
        )}
        <Pages count={d.count} page={d.page} p={p} />
      </section>
    </>
  );
}
