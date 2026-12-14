"use client";

import { useRef, useState, type FormEvent } from "react";
import { FormField } from "@/frontend/components/ui/form-field";
import type { WebsiteCampaign } from "@/domain/leads/enquiries";
import {
  visitWindowLabels,
  visitWindowSchema,
} from "@/domain/discovery/visits";
import styles from "./pg-guide.module.css";

export function PropertyEnquiryForm({
  slug,
  campaign,
  replyFrom,
  visit,
}: {
  slug: string;
  campaign: WebsiteCampaign;
  replyFrom: string;
  visit?: {
    moveIn?: string;
    today: string;
    firstVisit: string;
    lastVisit: string;
    timeZone: string;
  };
}) {
  const key = useRef<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const formId = visit ? "visit" : "enquiry";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    key.current ??= crypto.randomUUID();
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/pg/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          key: key.current,
          name: form.get("name"),
          email: form.get("email"),
          message: form.get("message"),
          campaign,
          availabilityEmailOptIn: form.has("availabilityEmailOptIn"),
          visit: visit
            ? {
                date: form.get("visitDate"),
                window: form.get("visitWindow"),
                moveIn: form.get("moveIn") || undefined,
              }
            : undefined,
        }),
      });
      if (response.ok) setSent(true);
      else if (response.status === 404)
        setError(
          visit
            ? "This PG is no longer accepting visit requests."
            : "This PG is no longer accepting enquiries.",
        );
      else if (response.status === 429)
        setError(
          visit
            ? "Please wait before sending another visit request."
            : "Please wait before sending another enquiry.",
        );
      else if (visit && response.status === 409)
        setError((await response.json()).error);
      else
        setError(
          visit
            ? "We couldn't send your visit request. Check your details and try again."
            : "We couldn't send your enquiry. Check your details and try again.",
        );
    } catch {
      setError("Connection interrupted. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return sent ? (
    <p role="status">
      {visit
        ? "Visit requested. Wait for an email confirming the date and time before you travel."
        : `Your enquiry was sent. ${replyFrom} can reply by email.`}
    </p>
  ) : (
    <form
      className="form-stack pg-enquiry-form"
      onSubmit={submit}
      aria-busy={pending}
    >
      <FormField
        id={`${formId}-name`}
        name="name"
        label={visit ? "Name for the visit" : "Your name"}
        autoComplete="name"
        minLength={2}
        maxLength={120}
        required
      />
      <FormField
        id={`${formId}-email`}
        name="email"
        label={visit ? "Email for the visit" : "Email address"}
        type="email"
        autoComplete="email"
        maxLength={254}
        required
      />
      {visit && (
        <div className={styles.visitFields}>
          <FormField
            id="visit-date"
            name="visitDate"
            label="Preferred visit date"
            type="date"
            min={visit.firstVisit}
            max={visit.lastVisit}
            required
          />
          <label className="form-field">
            <span>
              Preferred time (
              {visit.timeZone === "Asia/Kolkata"
                ? "India time"
                : visit.timeZone}
              )
            </span>
            <select
              className="input"
              name="visitWindow"
              defaultValue=""
              required
            >
              <option value="" disabled>
                Choose a time window
              </option>
              {visitWindowSchema.options.map((window) => (
                <option key={window} value={window}>
                  {visitWindowLabels[window]}
                </option>
              ))}
            </select>
          </label>
          <FormField
            id="visit-move-in"
            name="moveIn"
            label="Target move-in (optional)"
            type="date"
            min={visit.today}
            defaultValue={visit.moveIn}
          />
        </div>
      )}
      <label className="form-field">
        <span>{visit ? "Visit notes (optional)" : "Message (optional)"}</span>
        <textarea className="input" name="message" rows={3} maxLength={1000} />
      </label>
      {!visit && (
        <label className="pg-enquiry-preference">
          <input type="checkbox" name="availabilityEmailOptIn" />
          <span>Email me about future availability at this PG.</span>
        </label>
      )}
      <button className="button" type="submit" disabled={pending}>
        {pending ? "Sending…" : visit ? "Send visit request" : "Send enquiry"}
      </button>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </form>
  );
}
