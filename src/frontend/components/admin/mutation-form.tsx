"use client";
import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  localDateTimeToIso,
  ScheduleInputError,
} from "@/domain/operations/time";
export type Field = {
  name: string;
  label: string;
  type?:
    | "text"
    | "email"
    | "date"
    | "month"
    | "number"
    | "select"
    | "checkbox"
    | "tel";
  multiline?: boolean;
  maxLength?: number;
  dateTime?: boolean;
  required?: boolean;
  value?: string | number | boolean | null;
  options?: { value: string; label: string }[];
  hint?: string;
  min?: number;
  max?: number;
  pattern?: string;
};
export function MutationForm({
  fields = [],
  fixed = {},
  endpoint = "/api/admin/operations",
  method = "POST",
  submit,
  redirect,
  nullable = [],
  numeric = [],
  onSuccess,
  idempotent = false,
  timeZone = "Asia/Kolkata",
}: {
  fields?: Field[];
  fixed?: Record<string, unknown>;
  endpoint?: string;
  method?: "POST" | "PATCH";
  submit: string;
  redirect?: string;
  nullable?: string[];
  numeric?: string[];
  onSuccess?: () => void;
  idempotent?: boolean;
  timeZone?: string;
}) {
  const [pending, setPending] = useState(false),
    [message, setMessage] = useState(""),
    [failed, setFailed] = useState(false);
  const router = useRouter();
  const requestKey = useRef<string | null>(null);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    setFailed(false);
    const form = new FormData(event.currentTarget);
    const payload: Record<string, unknown> = { ...fixed };
    if (idempotent) {
      requestKey.current ??= crypto.randomUUID();
      payload.key = requestKey.current;
    }
    try {
      for (const f of fields) {
        const v = form.get(f.name);
        if (f.type === "checkbox") payload[f.name] = v === "on";
        else if (v === "" && nullable.includes(f.name)) payload[f.name] = null;
        else if (v !== "")
          payload[f.name] = f.dateTime
            ? localDateTimeToIso(String(v), timeZone)
            : numeric.includes(f.name)
              ? Number(v)
              : v;
      }
      const response = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) {
        setFailed(true);
        setMessage(result.error ?? "Check your details and try again.");
        return;
      }
      setMessage(
        typeof result.created === "number"
          ? `${result.created} invoices created; ${result.unchanged} already generated. ${result.skipped?.length ?? 0} stays need agreed rent setup.`
          : "Saved successfully.",
      );
      requestKey.current = null;
      if (redirect) router.push(redirect.replace(":id", result.id));
      router.refresh();
      onSuccess?.();
    } catch (error) {
      setFailed(true);
      setMessage(
        error instanceof ScheduleInputError
          ? error.message
          : "Connection interrupted. Refresh this record to check whether it saved before trying again.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <form className="admin-form" onSubmit={send}>
      <div className="admin-fields">
        {fields.map((f) => (
          <label
            key={f.name}
            className={f.type === "checkbox" ? "admin-check" : undefined}
          >
            <span>
              {f.label}
              {f.required && <span aria-hidden="true"> *</span>}
            </span>
            {f.type === "select" ? (
              <select
                name={f.name}
                defaultValue={String(f.value ?? "")}
                required={f.required}
              >
                {!f.required && <option value="">Not assigned</option>}
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : f.type === "checkbox" ? (
              <input
                type="checkbox"
                name={f.name}
                defaultChecked={Boolean(f.value)}
              />
            ) : f.multiline ? (
              <textarea
                name={f.name}
                required={f.required}
                defaultValue={String(f.value ?? "")}
                maxLength={f.maxLength ?? 4000}
                rows={5}
              />
            ) : (
              <input
                name={f.name}
                type={f.dateTime ? "datetime-local" : (f.type ?? "text")}
                required={f.required}
                defaultValue={
                  f.value === null || f.value === undefined
                    ? ""
                    : String(f.value)
                }
                min={f.min}
                max={f.max}
                pattern={f.pattern}
                maxLength={f.maxLength ?? (f.type === "email" ? 254 : 120)}
              />
            )}
            {f.hint && <small>{f.hint}</small>}
          </label>
        ))}
      </div>
      <div className="admin-form-footer">
        <button
          className="admin-button primary"
          disabled={pending}
          type="submit"
        >
          {pending ? "Saving…" : submit}
        </button>
        <p role={failed ? "alert" : "status"}>{message}</p>
      </div>
    </form>
  );
}
