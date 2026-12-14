"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { MutationForm } from "@/frontend/components/admin/mutation-form";

export function PropertyEditForm({
  property,
}: {
  property: {
    id: string;
    name: string;
    status: string;
    addressLine1: string | null;
    addressLine2: string | null;
    locality: string | null;
    city: string | null;
    state: string | null;
    postalCode: string | null;
    locationUrl: string | null;
    showFullAddressPublicly: boolean;
    publicListing: { listingStatus: string } | null;
    financeSettings: {
      timeZone: string;
      proration: string;
      dueDay: number;
    } | null;
  };
}) {
  return (
    <MutationForm
      endpoint={`/api/super-admin/properties/${property.id}`}
      submit="Save property configuration"
      nullable={[
        "addressLine1",
        "addressLine2",
        "locality",
        "city",
        "state",
        "postalCode",
        "locationUrl",
      ]}
      numeric={["dueDay"]}
      fields={[
        {
          name: "name",
          label: "Property name",
          required: true,
          value: property.name,
        },
        {
          name: "status",
          label: "Operational status",
          type: "select",
          required: true,
          value: property.status,
          options: [
            { value: "ACTIVE", label: "Active" },
            { value: "INACTIVE", label: "Inactive" },
          ],
        },
        {
          name: "addressLine1",
          label: "Address line 1",
          value: property.addressLine1,
        },
        {
          name: "addressLine2",
          label: "Address line 2",
          value: property.addressLine2,
        },
        { name: "locality", label: "Locality", value: property.locality },
        { name: "city", label: "City", value: property.city },
        { name: "state", label: "State", value: property.state },
        {
          name: "postalCode",
          label: "Postal code",
          value: property.postalCode,
        },
        {
          name: "locationUrl",
          label: "Google Maps or location link",
          value: property.locationUrl,
          maxLength: 2048,
          hint: "Paste the share link used for directions to this property.",
        },
        {
          name: "publishListing",
          label: "Publish this PG on APNASTAY",
          type: "checkbox",
          value: property.publicListing?.listingStatus === "PUBLISHED",
          hint: "Active PGs can appear on the homepage and in PG search.",
        },
        {
          name: "showFullAddressPublicly",
          label: "Show the full address on the public listing",
          type: "checkbox",
          value: property.showFullAddressPublicly,
        },
        {
          name: "timeZone",
          label: "Operational timezone",
          required: true,
          value: property.financeSettings?.timeZone ?? "Asia/Kolkata",
        },
        {
          name: "proration",
          label: "Rent proration",
          type: "select",
          required: true,
          value: property.financeSettings?.proration ?? "FULL_MONTH",
          options: [
            { value: "FULL_MONTH", label: "Full month" },
            { value: "DAILY_PRORATION", label: "Daily proration" },
          ],
        },
        {
          name: "dueDay",
          label: "Rent due day",
          type: "number",
          required: true,
          value: property.financeSettings?.dueDay ?? 5,
          min: 1,
          max: 28,
        },
      ]}
    />
  );
}

export function AdminInviteForm({
  properties,
}: {
  properties: { id: string; name: string; code: string }[];
}) {
  return (
    <MutationForm
      endpoint="/api/super-admin/invitations"
      submit="Send admin invitation"
      fields={[
        { name: "name", label: "Full name", required: true },
        { name: "email", label: "Email", type: "email", required: true },
        {
          name: "propertyId",
          label: "One APNASTAY property",
          type: "select",
          required: true,
          options: properties.map((property) => ({
            value: property.id,
            label: `${property.name} · ${property.code}`,
          })),
        },
      ]}
    />
  );
}

export function SuperAdminAction({
  endpoint,
  body,
  children,
  confirm,
  tone = "neutral",
}: {
  endpoint: string;
  body?: Record<string, unknown>;
  children: React.ReactNode;
  confirm?: string;
  tone?: "neutral" | "danger";
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();
  async function run() {
    if (confirm && !window.confirm(confirm)) return;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        ...(body
          ? {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }
          : {}),
      });
      const result = await response.json();
      if (!response.ok)
        setMessage(result.error ?? "Action could not be completed.");
      else {
        setMessage("Done.");
        router.refresh();
      }
    } catch {
      setMessage("Connection interrupted. Refresh before trying again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <span className="sa-inline-action">
      <button
        type="button"
        className={`sa-button ${tone === "danger" ? "danger" : ""}`}
        disabled={pending}
        onClick={run}
      >
        {pending ? "Working…" : children}
      </button>
      {message && <small role="status">{message}</small>}
    </span>
  );
}

export function SubscriptionPlanChangeForm({
  id,
  plans,
  currentPlanId,
}: {
  id: string;
  plans: { id: string; name: string; publishedListingLimit: number }[];
  currentPlanId: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !window.confirm(
        "Change this plan manually? No charge or proration will be recorded.",
      )
    )
      return;
    setPending(true);
    try {
      const planId = new FormData(event.currentTarget).get("planId");
      const response = await fetch(`/api/super-admin/subscriptions/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "change-plan", planId }),
      });
      const body = await response.json();
      setMessage(
        response.ok
          ? "Plan changed."
          : (body.error ?? "Could not change plan."),
      );
      if (response.ok) router.refresh();
    } catch {
      setMessage("Connection interrupted.");
    } finally {
      setPending(false);
    }
  }
  return (
    <form className="sa-subscription-plan-form" onSubmit={submit}>
      <label>
        Change plan
        <select
          name="planId"
          defaultValue={plans.find((p) => p.id !== currentPlanId)?.id ?? ""}
        >
          {plans
            .filter((p) => p.id !== currentPlanId)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.publishedListingLimit} listings
              </option>
            ))}
        </select>
      </label>
      <button
        className="sa-button"
        type="submit"
        disabled={pending || plans.length < 2}
      >
        Change
      </button>
      <small role="status">{message}</small>
    </form>
  );
}
