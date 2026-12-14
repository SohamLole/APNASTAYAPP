import Link from "next/link";
import { requirePortal } from "@/server/authorization/guards";
import { getStaffMember } from "@/server/repositories/workflows";
import { operationPaths } from "@/domain/operations/domain";
import { PageHeader, Status } from "@/frontend/components/admin/ui";
import { StaffForm } from "@/frontend/components/operations/ui";
import { DocumentsSection } from "@/frontend/components/documents/section";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePortal("admin");
  const s = await getStaffMember((await params).id);
  return (
    <>
      <PageHeader
        title={s.name}
        description="Staff profile and recent assigned work."
      />
      <div className="admin-profile-grid">
        <section className="admin-panel">
          <StaffForm key={s.version} row={s} />
          <p className="admin-help">
            Historical work and salary records are retained when staff leave.
          </p>
          <Link href="/admin/bills-salaries">Open Bills & Salaries</Link>
        </section>
        <div>
          <section className="admin-panel">
            <h2>Recent assignments</h2>
            {s.assignments.length ? (
              s.assignments.map((a) => (
                <p key={a.id}>
                  <Link href={`/admin/${operationPaths[a.kind]}/${a.id}`}>
                    {a.title}
                  </Link>{" "}
                  <Status value={a.status} />
                </p>
              ))
            ) : (
              <p>No work assigned yet.</p>
            )}
          </section>
          <DocumentsSection
            category="STAFF_DOCUMENT"
            context={{ staffId: s.id }}
          />
        </div>
      </div>
    </>
  );
}
