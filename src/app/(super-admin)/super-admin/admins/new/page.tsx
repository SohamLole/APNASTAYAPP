import { BusinessHeader } from "@/frontend/components/super-admin/ui";
import { AdminInviteForm } from "@/frontend/components/super-admin/forms";
import {
  getOwnedPropertyOptions,
  type SearchParams,
} from "@/server/repositories/super-admin";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const preferred = typeof params.property === "string" ? params.property : "";
  const properties = await getOwnedPropertyOptions();
  properties.sort((a, b) =>
    a.id === preferred
      ? -1
      : b.id === preferred
        ? 1
        : a.name.localeCompare(b.name),
  );
  return (
    <div className="sa-page narrow">
      <BusinessHeader
        eyebrow="People & access"
        title="Invite a Property Admin"
        description="The Admin receives a secure invitation and chooses their own credentials. Assignment is limited to one APNASTAY-owned property."
      />
      <section className="sa-panel">
        <h2>Admin invitation</h2>
        <p className="sa-note">
          No password is set here. Partner properties are intentionally
          unavailable.
        </p>
        {properties.length ? (
          <AdminInviteForm properties={properties} />
        ) : (
          <p className="sa-empty">
            Create an active APNASTAY property before inviting an Admin.
          </p>
        )}
      </section>
    </div>
  );
}
