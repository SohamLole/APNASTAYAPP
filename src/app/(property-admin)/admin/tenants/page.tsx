import Link from "next/link";
import { requirePortal } from "@/server/authorization/guards";
import {
  getAdminTenants,
  type SearchParams,
} from "@/server/repositories/admin";
import {
  PageHeader,
  SearchFilter,
  Status,
  Day,
  Empty,
  Pagination,
} from "@/frontend/components/admin/ui";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requirePortal("admin");
  const data = await getAdminTenants(await searchParams);
  return (
    <>
      <PageHeader
        title="Tenants"
        description="Find a resident, review their stay and help them settle in."
        action={{ href: "/admin/tenants/invite", label: "Invite tenant" }}
      />
      <section className="admin-panel">
        <SearchFilter
          q={data.q}
          status={data.status}
          options={[
            { value: "all", label: "All stays" },
            { value: "active", label: "Active stays" },
            { value: "pending", label: "Awaiting check-in" },
            { value: "past", label: "Past stays" },
          ]}
        />
        {data.rows.length ? (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Resident</th>
                <th>Room / bed</th>
                <th>Stay status</th>
                <th>Check-in</th>
                <th>Expected checkout</th>
                <th>Account</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((t) => (
                <tr key={t.id}>
                  <td data-label="Resident">
                    <Link
                      className="table-primary"
                      href={`/admin/tenants/${t.tenant.id}`}
                    >
                      {t.tenant.user.name}
                    </Link>
                    <small>{t.tenant.user.email}</small>
                  </td>
                  <td data-label="Room / bed">
                    {t.bedAssignments[0]
                      ? `${t.bedAssignments[0].bed.room.name} / ${t.bedAssignments[0].bed.bedCode}`
                      : "Unassigned"}
                  </td>
                  <td data-label="Stay status">
                    <Status value={t.lifecycle} />
                  </td>
                  <td data-label="Check-in">
                    <Day value={t.actualCheckInDate ?? t.expectedCheckIn} />
                  </td>
                  <td data-label="Expected checkout">
                    <Day value={t.expectedCheckoutDate} />
                  </td>
                  <td data-label="Account">
                    <Status value={t.tenant.user.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty
            title={
              data.q ? "No matching residents" : "No residents in this view"
            }
          >
            {data.q ? (
              "Try another name, email, phone, room or bed."
            ) : (
              <Link href="/admin/tenants/invite">
                Invite a tenant to start their stay.
              </Link>
            )}
          </Empty>
        )}
        <Pagination {...data} path="/admin/tenants" />
      </section>
    </>
  );
}
