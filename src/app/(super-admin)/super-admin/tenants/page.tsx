import Link from "next/link";
import {
  BusinessDate,
  BusinessHeader,
  Money,
  Pagination,
  Status,
  label,
} from "@/frontend/components/super-admin/ui";
import {
  getSuperAdminTenants,
  type SearchParams,
} from "@/server/repositories/super-admin";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const data = await getSuperAdminTenants(params);
  const query = new URLSearchParams(
    Object.entries(params).filter(([, value]) => typeof value === "string") as [
      string,
      string,
    ][],
  );
  return (
    <div className="sa-page">
      <BusinessHeader
        eyebrow="Owned-property residents"
        title="Tenants"
        description="Search operational tenant records across APNASTAY-owned properties with minimal business data."
      />
      <form className="sa-toolbar" method="get">
        <label>
          <span>Search tenants</span>
          <input
            name="q"
            defaultValue={data.q}
            placeholder="Name, email, property, room or bed"
          />
        </label>
        <label>
          <span>Property</span>
          <select name="property" defaultValue={data.propertyId}>
            <option value="">All properties</option>
            {data.properties.map((property) => (
              <option key={property.id} value={property.id}>
                {property.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Stay</span>
          <select name="status" defaultValue={data.status}>
            <option value="all">All stays</option>
            <option value="active">Active</option>
            <option value="pending">Pending</option>
            <option value="past">Past</option>
          </select>
        </label>
        <button className="sa-button" type="submit">
          Filter
        </button>
        <Link href="/super-admin/tenants">Clear</Link>
      </form>
      <section className="sa-panel wide">
        <div className="sa-section-heading">
          <h2>{data.count} stay records</h2>
          <span>Sensitive documents excluded</span>
        </div>
        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>Tenant</th>
                <th>Property</th>
                <th>Room / bed</th>
                <th>Stay</th>
                <th>Check-in</th>
                <th>Expected checkout</th>
                <th>Account / identity</th>
                <th>Outstanding</th>
                <th>Open requests</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((stay) => (
                <tr key={stay.id}>
                  <td data-label="Tenant">
                    <Link
                      className="sa-primary-link"
                      href={`/super-admin/tenants/${stay.tenant.id}`}
                    >
                      {stay.tenant.user.name}
                    </Link>
                  </td>
                  <td data-label="Property">{stay.property.name}</td>
                  <td data-label="Room / bed">
                    {stay.bedAssignments[0]
                      ? `${stay.bedAssignments[0].bed.room.name} / ${stay.bedAssignments[0].bed.bedCode}`
                      : "Unassigned"}
                  </td>
                  <td data-label="Stay">
                    <Status>{label(stay.lifecycle)}</Status>
                  </td>
                  <td data-label="Check-in">
                    <BusinessDate
                      value={stay.actualCheckInDate ?? stay.expectedCheckIn}
                    />
                  </td>
                  <td data-label="Expected checkout">
                    <BusinessDate value={stay.expectedCheckoutDate} />
                  </td>
                  <td data-label="Account / identity">
                    <span>{label(stay.tenant.user.status)}</span>
                    <small>
                      {stay.tenant.identityVerifications[0]
                        ? label(stay.tenant.identityVerifications[0].status)
                        : "Not started"}
                    </small>
                  </td>
                  <td data-label="Outstanding">
                    <Money value={stay.outstandingPaise} />
                  </td>
                  <td data-label="Open requests">
                    {stay.openRequests}
                    {stay.leavingNotices[0] && (
                      <small>
                        Leaving: {label(stay.leavingNotices[0].status)}
                      </small>
                    )}
                  </td>
                </tr>
              ))}
              {!data.rows.length && (
                <tr>
                  <td colSpan={9} className="sa-empty">
                    No tenant records match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      <Pagination
        page={data.page}
        count={data.count}
        pageSize={30}
        href={(next) => {
          query.set("page", String(next));
          return `?${query}`;
        }}
      />
    </div>
  );
}
