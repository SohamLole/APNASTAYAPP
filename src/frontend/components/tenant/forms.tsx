"use client";
import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { tenantOperationCategories } from "@/domain/tenants/portal";
import { label } from "@/domain/admin/domain";

async function submitJson(body: Record<string, unknown>) {
  const response = await fetch("/api/tenant/portal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.error || "This request could not be completed.");
  return result;
}

export function RequestForm({
  kind,
}: {
  kind: "MAINTENANCE" | "COMPLAINT" | "REQUEST";
}) {
  const router = useRouter(),
    [pending, setPending] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setMessage("");
    const form = event.currentTarget,
      data = new FormData(form);
    try {
      await submitJson({
        action: "operation.create",
        kind,
        title: data.get("title"),
        description: data.get("description"),
        category: data.get("category"),
        priority: data.get("priority"),
        location: kind === "MAINTENANCE" ? data.get("location") : "ROOM",
      });
      setMessage(
        kind === "COMPLAINT"
          ? "Your complaint was submitted privately."
          : "Your request was submitted.",
      );
      form.reset();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <form
      className={`tenant-form ${kind === "COMPLAINT" ? "sensitive" : ""}`}
      onSubmit={submit}
    >
      {kind === "COMPLAINT" && (
        <p className="privacy-note">
          Complaints are handled as sensitive records. Only Tenant-visible
          responses appear here.
        </p>
      )}
      <div className="tenant-fields">
        <label>
          Subject
          <input name="title" required maxLength={160} />
        </label>
        <label>
          Category
          <select name="category" required>
            {tenantOperationCategories[kind].map((value) => (
              <option key={value} value={value}>
                {label(value)}
              </option>
            ))}
          </select>
        </label>
        {kind === "MAINTENANCE" && (
          <label>
            Location
            <select name="location">
              <option value="ROOM">My room</option>
              <option value="BED">My bed</option>
              <option value="PROPERTY">Property / common area</option>
            </select>
          </label>
        )}
        <label>
          Priority
          <select name="priority" defaultValue="NORMAL">
            <option>LOW</option>
            <option>NORMAL</option>
            <option>HIGH</option>
            <option>URGENT</option>
          </select>
        </label>
        <label className="full">
          What should we know?
          <textarea name="description" required maxLength={4000} rows={5} />
        </label>
      </div>
      <div className="tenant-form-footer">
        <button className="tenant-button primary" disabled={pending}>
          {pending
            ? "Submitting…"
            : kind === "COMPLAINT"
              ? "Submit complaint"
              : "Submit request"}
        </button>
        <p role="status">{message}</p>
        <p role="alert">{error}</p>
      </div>
    </form>
  );
}

export function ResponseForm({ id }: { id: string }) {
  const router = useRouter(),
    [pending, setPending] = useState(false),
    [message, setMessage] = useState("");
  return (
    <form
      className="tenant-response"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget,
          body = new FormData(form).get("body");
        setPending(true);
        setMessage("");
        try {
          await submitJson({ action: "operation.respond", id, body });
          form.reset();
          router.refresh();
        } catch (e) {
          setMessage(e instanceof Error ? e.message : "Try again.");
        } finally {
          setPending(false);
        }
      }}
    >
      <label>
        Add a response
        <textarea name="body" required maxLength={2000} rows={3} />
      </label>
      <button className="tenant-button" disabled={pending}>
        {pending ? "Sending…" : "Send response"}
      </button>
      <p role="status">{message}</p>
    </form>
  );
}

type Profile = Record<string, string | null>;
export function ProfileForm({ profile }: { profile: Profile }) {
  const router = useRouter(),
    [pending, setPending] = useState(false),
    [message, setMessage] = useState("");
  const fields = useMemo(
    () =>
      [
        ["name", "Full name", "text", 160],
        ["phone", "Phone", "tel", 30],
        ["dateOfBirth", "Date of birth", "date", 10],
        ["gender", "Gender (if provided)", "text", 40],
        ["permanentAddress", "Permanent address", "textarea", 1000],
        ["previousAddress", "Previous address", "textarea", 1000],
        ["companyName", "Company", "text", 160],
        ["employeeId", "Employee ID", "text", 80],
        ["designation", "Designation", "text", 120],
        ["joiningDate", "Joining date", "date", 10],
        ["officeContact", "Office contact", "text", 120],
        ["officeAddress", "Office address", "textarea", 1000],
        ["emergencyName", "Emergency contact name", "text", 160],
        ["emergencyRelationship", "Relationship", "text", 80],
        ["emergencyPhone", "Emergency phone", "tel", 30],
        ["emergencyAddress", "Emergency contact address", "textarea", 1000],
      ] as const,
    [],
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await submitJson({ action: "profile.update", ...data });
      setMessage("Profile saved.");
      router.refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <form className="tenant-form" onSubmit={submit}>
      <div className="tenant-fields">
        {fields.map(([name, title, type, max]) => (
          <label
            key={name}
            className={type === "textarea" ? "full" : undefined}
          >
            {title}
            {type === "textarea" ? (
              <textarea
                name={name}
                defaultValue={profile[name] ?? ""}
                maxLength={max}
                rows={3}
              />
            ) : (
              <input
                name={name}
                type={type}
                defaultValue={profile[name] ?? ""}
                maxLength={max}
                required={name === "name"}
              />
            )}
          </label>
        ))}
      </div>
      <div className="tenant-form-footer">
        <button className="tenant-button primary" disabled={pending}>
          {pending ? "Saving…" : "Save profile"}
        </button>
        <p role="status">{message}</p>
      </div>
    </form>
  );
}

export function LeavingNoticeForm() {
  const router = useRouter(),
    [pending, setPending] = useState(false),
    [message, setMessage] = useState("");
  return (
    <form
      className="tenant-form"
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        setMessage("");
        const form = event.currentTarget,
          data = Object.fromEntries(new FormData(form));
        try {
          await submitJson({ action: "leaving.submit", ...data });
          form.reset();
          router.refresh();
        } catch (e) {
          setMessage(e instanceof Error ? e.message : "Try again.");
        } finally {
          setPending(false);
        }
      }}
    >
      <div className="tenant-fields">
        <label>
          Notice type
          <select name="type">
            <option value="END_OF_STAY">End of stay</option>
            <option value="EARLY_EXIT">Early exit</option>
            <option value="OTHER">Other</option>
          </select>
        </label>
        <label>
          Intended leaving date
          <input name="intendedLeavingDate" type="date" required />
        </label>
        <label>
          Expected checkout date
          <input name="expectedCheckoutDate" type="date" required />
        </label>
        <label className="full">
          Reason (optional)
          <input name="reason" maxLength={500} />
        </label>
        <label className="full">
          Anything else? (optional)
          <textarea name="notes" maxLength={2000} rows={4} />
        </label>
      </div>
      <p className="form-guidance">
        Submitting a notice does not check you out or settle charges and
        deposits. The property team will review it.
      </p>
      <div className="tenant-form-footer">
        <button className="tenant-button primary" disabled={pending}>
          {pending ? "Submitting…" : "Submit leaving notice"}
        </button>
        <p role="status">{message}</p>
      </div>
    </form>
  );
}

export function CancelLeavingNotice({ id }: { id: string }) {
  const router = useRouter(),
    [pending, setPending] = useState(false);
  return (
    <button
      className="tenant-button subtle"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        try {
          await submitJson({ action: "leaving.cancel", id });
          router.refresh();
        } finally {
          setPending(false);
        }
      }}
    >
      {pending ? "Cancelling…" : "Cancel notice"}
    </button>
  );
}

export function DocumentUpload({
  requests,
}: {
  requests: { id: string; title: string; kind: string }[];
}) {
  const router = useRouter(),
    [category, setCategory] = useState("TENANT_IDENTITY"),
    [pending, setPending] = useState(false),
    [message, setMessage] = useState("");
  const attachment = category.endsWith("_ATTACHMENT");
  return (
    <form
      className="tenant-form compact"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        setPending(true);
        setMessage("");
        try {
          const response = await fetch("/api/tenant/documents", {
            method: "POST",
            body: new FormData(form),
          });
          if (response.status === 413)
            throw new Error(
              "This file exceeds the upload limit. Choose a smaller copy.",
            );
          const result = await response.json();
          if (!response.ok) throw new Error(result.error);
          setMessage(
            "Uploaded securely. It remains unavailable until scanning is complete.",
          );
          form.reset();
          router.refresh();
        } catch (e) {
          setMessage(e instanceof Error ? e.message : "Upload interrupted.");
        } finally {
          setPending(false);
        }
      }}
    >
      <div className="tenant-fields">
        <label>
          Document category
          <select
            name="category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="TENANT_IDENTITY">Identity submission</option>
            <option value="TENANT_EMPLOYMENT">Employment document</option>
            <option value="MAINTENANCE_ATTACHMENT">Maintenance evidence</option>
            <option value="COMPLAINT_ATTACHMENT">Complaint evidence</option>
            <option value="REQUEST_ATTACHMENT">Request attachment</option>
          </select>
        </label>
        {attachment && (
          <label>
            Related request
            <select name="requestId" required>
              <option value="">Choose a request</option>
              {requests
                .filter((request) => `${request.kind}_ATTACHMENT` === category)
                .map((request) => (
                  <option key={request.id} value={request.id}>
                    {request.title}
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
            accept=".pdf,.jpg,.jpeg,.png"
            required
          />
          <small>PDF up to 15 MB; JPEG or PNG up to 10 MB.</small>
        </label>
      </div>
      <div className="tenant-form-footer">
        <button className="tenant-button" disabled={pending}>
          {pending ? "Uploading…" : "Upload document"}
        </button>
        <p role="status">{message}</p>
      </div>
    </form>
  );
}

export function TenantPrintButton() {
  return (
    <button className="tenant-button" onClick={() => window.print()}>
      Print / save
    </button>
  );
}
