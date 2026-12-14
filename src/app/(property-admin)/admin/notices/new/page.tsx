import { requirePortal } from "@/server/authorization/guards";
import { getWorkflowOptions } from "@/server/repositories/workflows";
import { PageHeader } from "@/frontend/components/admin/ui";
import { NoticeForm } from "@/frontend/components/operations/ui";
export default async function Page() {
  await requirePortal("admin");
  return (
    <>
      <PageHeader
        title="Create notice"
        description="Save a draft, then review the audience before publishing."
      />
      <section className="admin-panel form-panel">
        <NoticeForm options={await getWorkflowOptions()} />
      </section>
    </>
  );
}
