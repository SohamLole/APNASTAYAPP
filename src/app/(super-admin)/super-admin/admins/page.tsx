import Link from "next/link";
import {
  BusinessHeader,
  Pagination,
  Status,
  label,
} from "@/frontend/components/super-admin/ui";
import {
  getSuperAdminAdmins,
  type SearchParams,
} from "@/server/repositories/super-admin";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const data = await getSuperAdminAdmins(params);
  const query = new URLSearchParams(
    Object.entries(params).filter(([, value]) => typeof value === "string") as [
      string,
      string,
    ][],
  );
  return (
    <div className="sa-page">
      <BusinessHeader
        eyebrow="People & access"
        title="Property Admins"
        description="Manage the one-property assignments and activation state of APNASTAY Property Admins."
        action={{
          href: "/super-admin/admins/new",
          label: "Invite Property Admin",
        }}
      />
      <form className="sa-toolbar" method="get">
        <label>
          <span>Search admins</span>
          <input
            name="q"
            defaultValue={data.q}
            placeholder="Name, email or property"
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
          <span>Status</span>
          <select name="status" defaultValue={data.status}>
            <option value="all">All statuses</option>
            <option value="INVITED">Invited</option>
            <option value="ENABLED">Enabled</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
        </label>
        <button className="sa-button" type="submit">
          Filter
        </button>
        <Link href="/super-admin/admins">Clear</Link>
      </form>
      <section className="sa-panel wide">
        <div className="sa-section-heading">
          <div>
            <p className="eyebrow">Assigned access</p>
            <h2>{data.count} Property Admins</h2>
          </div>
          <span>Exactly one property each</span>
        </div>
        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>Admin</th>
                <th>Property</th>
                <th>Account</th>
                <th>Invitation</th>
                <th>Assigned</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((admin) => {
                const invite = admin.invitations[0];
                const inviteState = invite?.consumedAt
                  ? "Activated"
                  : invite?.revokedAt
                    ? "Cancelled"
                    : invite && invite.expiresAt < new Date()
                      ? "Expired"
                      : invite
                        ? "Pending"
                        : "—";
                return (
                  <tr key={admin.id}>
                    <td data-label="Admin">
                      <Link
                        className="sa-primary-link"
                        href={`/super-admin/admins/${admin.id}`}
                      >
                        {admin.name}
                      </Link>
                      <small>{admin.email}</small>
                    </td>
                    <td data-label="Property">
                      {admin.assignment?.property.name}
                      <small>{admin.assignment?.property.code}</small>
                    </td>
                    <td data-label="Account">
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
                    </td>
                    <td data-label="Invitation">{inviteState}</td>
                    <td data-label="Assigned">
                      {admin.assignment?.createdAt.toISOString().slice(0, 10)}
                    </td>
                    <td>
                      <Link
                        href={`/super-admin/properties/${admin.assignment?.property.id}/dashboard`}
                      >
                        View dashboard
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {!data.rows.length && (
                <tr>
                  <td className="sa-empty" colSpan={6}>
                    No Property Admins match these filters.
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
        pageSize={25}
        href={(next) => {
          query.set("page", String(next));
          return `?${query}`;
        }}
      />
    </div>
  );
}
