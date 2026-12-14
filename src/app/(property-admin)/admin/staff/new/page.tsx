import { requirePortal } from "@/server/authorization/guards";
import { PageHeader } from "@/frontend/components/admin/ui";
import { StaffForm } from "@/frontend/components/operations/ui";
export default async function Page() {
  await requirePortal("admin");
  return (
    <>
      <PageHeader
        title="Add staff"
        description="Create an operational staff record. This does not create a login account."
      />
      <section className="admin-panel form-panel">
        <StaffForm />
      </section>
    </>
  );
}
