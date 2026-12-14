import { notFound } from "next/navigation";
import { requirePortal } from "@/server/authorization/guards";
import { getWorkflowOptions } from "@/server/repositories/workflows";
import { operationPaths, type Kind } from "@/domain/operations/domain";
import { PageHeader } from "@/frontend/components/admin/ui";
import { OperationCreate } from "@/frontend/components/operations/ui";
export default async function Page({
  params,
}: {
  params: Promise<{ module: string }>;
}) {
  await requirePortal("admin");
  const { module } = await params,
    kind = (Object.keys(operationPaths) as Kind[]).find(
      (k) => operationPaths[k] === module,
    );
  if (!kind) notFound();
  return (
    <>
      <PageHeader
        title={
          "Create " +
          (kind === "MAINTENANCE"
            ? "maintenance request"
            : kind === "COMPLAINT"
              ? "complaint"
              : "request")
        }
        description="Record the issue and who needs help. Assignment and scheduling follow on its detail page."
      />
      <section className="admin-panel form-panel">
        <OperationCreate kind={kind} options={await getWorkflowOptions()} />
      </section>
    </>
  );
}
