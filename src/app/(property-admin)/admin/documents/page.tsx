import {
  requirePortal,
  requirePropertyAdmin,
} from "@/server/authorization/guards";
import { getDb } from "@/database/client";
import { getDocuments } from "@/server/documents/service";
import { storageAvailable } from "@/server/documents/storage";
import {
  getWorkflowOptions,
  type Params,
} from "@/server/repositories/workflows";
import { PageHeader, Empty } from "@/frontend/components/admin/ui";
import { Pages } from "@/frontend/components/operations/ui";
import { DocumentRows } from "@/frontend/components/documents/section";
import {
  DocumentUpload,
  type DocumentOptions,
} from "@/frontend/components/documents/upload";
import type { DocumentInput } from "@/domain/operations/schemas";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  await requirePortal("admin");
  const p = await searchParams,
    { assignedPropertyId: propertyId } = await requirePropertyAdmin(),
    db = getDb();
  const [d, o, requests, expenses, bills, salaries] = await Promise.all([
    getDocuments(p),
    getWorkflowOptions(),
    db.operationalRequest.findMany({
      where: { propertyId },
      select: { id: true, title: true, kind: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    db.expense.findMany({
      where: { propertyId },
      select: { id: true, description: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    db.bill.findMany({
      where: { propertyId },
      select: { id: true, description: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    db.salaryObligation.findMany({
      where: { propertyId },
      select: {
        id: true,
        periodStart: true,
        staff: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
  ]);
  const options: DocumentOptions = {
    TENANT_IDENTITY: o.stays,
    TENANT_EMPLOYMENT: o.stays,
    TENANCY_AGREEMENT: o.stays,
    STAFF_DOCUMENT: o.staff,
    EXPENSE_RECEIPT: expenses.map((e) => ({ id: e.id, name: e.description })),
    BILL: bills.map((b) => ({ id: b.id, name: b.description })),
    SALARY_PROOF: salaries.map((s) => ({
      id: s.id,
      name: s.staff.name + " / " + s.periodStart.toISOString().slice(0, 7),
    })),
  };
  for (const kind of ["MAINTENANCE", "COMPLAINT", "REQUEST"])
    options[kind + "_ATTACHMENT"] = requests
      .filter((r) => r.kind === kind)
      .map((r) => ({ id: r.id, name: r.title }));
  const context = Object.fromEntries(
    Object.entries(p).filter(
      (entry): entry is [string, string] =>
        [
          "tenancyId",
          "requestId",
          "expenseId",
          "billId",
          "staffId",
          "salaryId",
        ].includes(entry[0]) && typeof entry[1] === "string",
    ),
  );
  // A direct context link may refer to an older request outside the selector's
  // bounded recent list. Resolve its kind independently within the live scope.
  const linkedRequest = context.requestId
    ? await db.operationalRequest.findFirstOrThrow({
        where: { id: context.requestId, propertyId },
        select: { kind: true },
      })
    : null;
  const category: DocumentInput["category"] | undefined = context.expenseId
    ? "EXPENSE_RECEIPT"
    : context.billId
      ? "BILL"
      : context.salaryId
        ? "SALARY_PROOF"
        : context.staffId
          ? "STAFF_DOCUMENT"
          : context.tenancyId
            ? "TENANCY_AGREEMENT"
            : context.requestId
              ? ((linkedRequest!.kind +
                  "_ATTACHMENT") as DocumentInput["category"])
              : undefined;
  return (
    <>
      <PageHeader
        title="Documents"
        description="Private property records and attachments. Uploading a document does not verify an identity."
      />
      <section className="admin-panel">
        <h2>Upload a document</h2>
        {!storageAvailable() && (
          <p>
            Private production storage is not configured. Uploads and downloads
            are disabled.
          </p>
        )}
        <DocumentUpload
          options={options}
          context={context}
          category={category}
          disabled={!storageAvailable()}
        />
        <p className="admin-help">
          Files stay pending until a scanner returns a clean result. Do not
          upload real identity documents in development.
        </p>
      </section>
      <section className="admin-panel">
        <form className="admin-toolbar" role="search">
          <label>
            Search filenames
            <input name="q" defaultValue={d.q} />
          </label>
          {Object.entries(p)
            .filter(([k, v]) => k.endsWith("Id") && typeof v === "string")
            .map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={String(v)} />
            ))}
          <button className="admin-button">Search</button>
        </form>
        {d.rows.length ? (
          <DocumentRows rows={d.rows} />
        ) : (
          <Empty title="No documents available.">
            Upload a relevant property record or attachment.
          </Empty>
        )}
        <Pages count={d.count} page={d.page} p={p} />
      </section>
    </>
  );
}
