import Link from "next/link";
import {
  BusinessHeader,
  Pagination,
  PerformanceTable,
  PeriodControl,
} from "@/frontend/components/super-admin/ui";
import {
  getSuperAdminProperties,
  type SearchParams,
} from "@/server/repositories/super-admin";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const data = await getSuperAdminProperties(params);
  const query = new URLSearchParams(
    Object.entries(params).filter(([, value]) => typeof value === "string") as [
      string,
      string,
    ][],
  );
  return (
    <div className="sa-page">
      <BusinessHeader
        eyebrow="Owned portfolio"
        title="APNASTAY Properties"
        description="Compare owned-property occupancy, financial performance, administration, and operational demand."
        action={{
          href: "/super-admin/properties/new",
          label: "Create property",
        }}
      />
      <PeriodControl params={params} />
      <form className="sa-toolbar" method="get">
        <label>
          <span>Search properties</span>
          <input
            name="q"
            defaultValue={data.q}
            placeholder="Name, code, city or locality"
          />
        </label>
        <label>
          <span>Status</span>
          <select name="status" defaultValue={data.status}>
            <option value="all">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </label>
        <button className="sa-button" type="submit">
          Filter
        </button>
        <Link href="/super-admin/properties">Clear</Link>
      </form>
      <section className="sa-panel wide">
        <div className="sa-section-heading">
          <div>
            <p className="eyebrow">Comparison</p>
            <h2>{data.count} owned properties</h2>
          </div>
          <span>{data.period.label}</span>
        </div>
        <PerformanceTable rows={data.rows} />
      </section>
      <Pagination
        page={data.page}
        count={data.count}
        pageSize={25}
        href={(next) => {
          query.set("page", String(next));
          return `?${query}`;
        }}
      />
    </div>
  );
}
