"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { documentCategories } from "@/domain/operations/domain";
import type { DocumentInput } from "@/domain/operations/schemas";
export type DocumentOptions = Record<string, { id: string; name: string }[]>;
export function DocumentUpload({
  context = {},
  category,
  options,
  disabled = false,
}: {
  context?: Record<string, string>;
  category?: DocumentInput["category"];
  options?: DocumentOptions;
  disabled?: boolean;
}) {
  const router = useRouter(),
    [selected, setSelected] = useState(category ?? "PROPERTY_DOCUMENT"),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const field =
    selected.startsWith("TENANT_") || selected === "TENANCY_AGREEMENT"
      ? "tenancyId"
      : selected.endsWith("_ATTACHMENT")
        ? "requestId"
        : selected === "BILL"
          ? "billId"
          : selected === "EXPENSE_RECEIPT"
            ? "expenseId"
            : selected === "STAFF_DOCUMENT"
              ? "staffId"
              : selected === "SALARY_PROOF"
                ? "salaryId"
                : null;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError("");
    setMessage("");
    const form = e.currentTarget,
      data = new FormData(form);
    data.set("category", selected);
    for (const [k, v] of Object.entries(context)) data.set(k, v);
    try {
      const response = await fetch("/api/admin/documents", {
        method: "POST",
        body: data,
      });
      if (response.status === 413) {
        setError("This file exceeds the upload limit. Choose a smaller copy.");
        return;
      }
      const result = await response.json();
      if (!response.ok) {
        setError(result.error);
        return;
      }
      setMessage(
        "Uploaded. Scanning is pending; download is unavailable until a clean result is recorded.",
      );
      form.reset();
      router.refresh();
    } catch {
      setError("Upload interrupted. Review the document list before retrying.");
    } finally {
      setPending(false);
    }
  }
  return (
    <form className="admin-form" onSubmit={submit}>
      <div className="admin-fields">
        {!category && (
          <label>
            Document category
            <select
              value={selected}
              onChange={(e) => setSelected(e.target.value as typeof selected)}
            >
              {documentCategories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        )}
        {field && !context[field] && (
          <label>
            Related record
            <select key={selected} name={field} required>
              <option value="">Choose a record</option>
              {options?.[selected]?.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          File
          <input
            type="file"
            name="file"
            required
            accept=".pdf,.jpg,.jpeg,.png"
            disabled={disabled}
          />
          <small>PDF up to 15 MB; JPEG or PNG up to 10 MB.</small>
        </label>
      </div>
      <div className="admin-form-footer">
        <button className="admin-button primary" disabled={pending || disabled}>
          {pending ? "Uploading…" : "Upload document"}
        </button>
        <p role="alert">{error}</p>
        <p role="status">{message}</p>
      </div>
    </form>
  );
}
export function ScanButton({ id }: { id: string }) {
  const router = useRouter(),
    [pending, setPending] = useState(false),
    [message, setMessage] = useState("");
  return (
    <div>
      <button
        className="admin-button"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          try {
            const r = await fetch("/api/admin/documents", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id }),
              }),
              d = await r.json();
            setMessage(
              r.ok
                ? d.status === "PENDING_SCAN"
                  ? "Scanner unavailable. File remains pending."
                  : "Scan result recorded."
                : d.error,
            );
            router.refresh();
          } catch {
            setMessage("Could not request a scan.");
          } finally {
            setPending(false);
          }
        }}
      >
        Request scan
      </button>
      <p role="status">{message}</p>
    </div>
  );
}

export function ManualReviewButton({
  id,
  reviewed,
}: {
  id: string;
  reviewed: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [reason, setReason] = useState("DOCUMENT_UNREADABLE");
  const [message, setMessage] = useState("");
  async function review(decision: "APPROVE" | "REJECT") {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/identity/manual-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: id,
          decision,
          ...(decision === "REJECT" ? { reason } : {}),
        }),
      });
      const result = await response.json();
      setMessage(
        response.ok
          ? decision === "APPROVE"
            ? "Recorded as manually reviewed. No government assurance was granted."
            : "Manual review rejection recorded."
          : result.error,
      );
      if (response.ok) router.refresh();
    } catch {
      setMessage("The manual review could not be recorded.");
    } finally {
      setPending(false);
    }
  }
  if (reviewed) return <small>Manual review already recorded.</small>;
  return (
    <details className="admin-details">
      <summary>Manual identity review</summary>
      <p className="admin-help">
        Approval records manual document review only. It never creates
        government-backed verification.
      </p>
      <button
        type="button"
        className="admin-button"
        disabled={pending}
        onClick={() => review("APPROVE")}
      >
        Record manual review
      </button>
      <label>
        Rejection reason
        <select
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        >
          <option value="DOCUMENT_UNREADABLE">Document unreadable</option>
          <option value="DETAILS_MISMATCH">Details mismatch</option>
          <option value="UNSUPPORTED_DOCUMENT">Unsupported document</option>
        </select>
      </label>
      <button
        type="button"
        className="admin-button"
        disabled={pending}
        onClick={() => review("REJECT")}
      >
        Reject manual review
      </button>
      <p role="status">{message}</p>
    </details>
  );
}
