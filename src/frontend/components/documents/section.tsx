import Link from "next/link";
import { getDocuments } from "@/server/documents/service";
import { storageAvailable } from "@/server/documents/storage";
import { Status, Day } from "@/frontend/components/admin/ui";
import { DocumentUpload, ManualReviewButton, ScanButton } from "./upload";
import type { DocumentInput } from "@/domain/operations/schemas";
export function DocumentRows({
  rows,
}: {
  rows: Awaited<ReturnType<typeof getDocuments>>["rows"];
}) {
  return (
    <>
      {rows.map((d) => (
        <div className="document-row" key={d.id}>
          <div>
            <strong>{d.filename}</strong>
            <small>
              {d.category.replaceAll("_", " ")} · <Day value={d.createdAt} /> ·{" "}
              {Math.ceil(d.size / 1024)} KB
            </small>
            <Status value={d.status} />
            {d.scanProvider === "DEVELOPMENT_FIXTURE_MOCK" && (
              <small>
                Fictional fixture mock result — no antivirus scan claimed.
              </small>
            )}
          </div>
          <div>
            {d.status === "AVAILABLE" ? (
              <>
                <a
                  className="admin-button"
                  href={`/api/admin/documents/${d.id}`}
                  download
                >
                  Download
                </a>
                {d.category === "TENANT_IDENTITY" && d.tenancyId && (
                  <ManualReviewButton
                    id={d.id}
                    reviewed={
                      Boolean(d.identityVerification) &&
                      d.identityVerification?.status !== "PENDING"
                    }
                  />
                )}
              </>
            ) : d.status === "PENDING_SCAN" ? (
              <ScanButton id={d.id} />
            ) : null}
          </div>
        </div>
      ))}
    </>
  );
}
export async function DocumentsSection({
  context,
  category,
}: {
  context: Record<string, string>;
  category: DocumentInput["category"];
}) {
  const d = await getDocuments(context),
    available = storageAvailable();
  return (
    <section className="admin-panel">
      <h2>Documents</h2>
      {d.rows.length ? (
        <DocumentRows rows={d.rows} />
      ) : (
        <p className="admin-help">No documents available.</p>
      )}
      <Link href={"/admin/documents?" + new URLSearchParams(context)}>
        Open document register
      </Link>
      <details className="admin-details">
        <summary>Attach document</summary>
        {!available && (
          <p className="admin-help">
            Private production storage is not configured. Uploads are disabled.
          </p>
        )}
        <DocumentUpload
          category={category}
          context={context}
          disabled={!available}
        />
      </details>
    </section>
  );
}
