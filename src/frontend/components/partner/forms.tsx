"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { MutationForm } from "@/frontend/components/admin/mutation-form";
import {
  uploadPropertyPhoto,
  type PhotoDetails,
} from "./property-photo-upload";

const organizationFields = (organization?: Record<string, string | null>) => [
  {
    name: "brandName",
    label: "Brand / organization name",
    required: true,
    value: organization?.brandName,
  },
  {
    name: "legalName",
    label: "Legal business name",
    required: true,
    value: organization?.legalName,
  },
  {
    name: "businessEmail",
    label: "Business email",
    type: "email" as const,
    required: true,
    value: organization?.businessEmail,
  },
  {
    name: "billingEmail",
    label: "Billing email",
    type: "email" as const,
    required: true,
    value: organization?.billingEmail,
  },
  {
    name: "phone",
    label: "Business phone (+country code)",
    type: "tel" as const,
    required: true,
    value: organization?.phone,
  },
  {
    name: "authorizedRepresentative",
    label: "Authorized representative",
    value: organization?.authorizedRepresentative,
  },
  {
    name: "addressLine1",
    label: "Business address",
    value: organization?.addressLine1,
  },
  {
    name: "addressLine2",
    label: "Address line 2",
    value: organization?.addressLine2,
  },
  { name: "city", label: "City", value: organization?.city },
  { name: "state", label: "State", value: organization?.state },
  { name: "postalCode", label: "Postal code", value: organization?.postalCode },
];
const orgNullable = [
  "authorizedRepresentative",
  "addressLine1",
  "addressLine2",
  "city",
  "state",
  "postalCode",
];
export function OrganizationForm({
  organization,
}: {
  organization?: Record<string, string | null>;
}) {
  return (
    <MutationForm
      endpoint="/api/partner/organization"
      method={organization ? "PATCH" : "POST"}
      submit={organization ? "Save organization" : "Create organization"}
      redirect={organization ? undefined : "/partner"}
      fields={organizationFields(organization)}
      nullable={orgNullable}
    />
  );
}
type PropertyValues = {
  id: string;
  name: string;
  addressLine1: string | null;
  addressLine2: string | null;
  locality: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  locationUrl: string | null;
  showFullAddressPublicly: boolean;
  subscriptionTenantLimit: number;
  status: string;
};
const propertyFields = (
  property?: PropertyValues,
  canManageCapacity = true,
) => [
  {
    name: "name",
    label: "PG property name",
    required: true,
    value: property?.name,
  },
  {
    name: "addressLine1",
    label: "Street address",
    value: property?.addressLine1,
  },
  {
    name: "addressLine2",
    label: "Address line 2",
    value: property?.addressLine2,
  },
  { name: "locality", label: "Locality", value: property?.locality },
  { name: "city", label: "City", value: property?.city },
  { name: "state", label: "State", value: property?.state },
  { name: "postalCode", label: "Postal code", value: property?.postalCode },
  {
    name: "locationUrl",
    label: "Google Maps or location link",
    value: property?.locationUrl,
    maxLength: 2048,
    hint: "Paste the share link visitors and staff should use for directions.",
  },
  ...(canManageCapacity
    ? [
        {
          name: "subscriptionTenantLimit",
          label: "Licensed tenant capacity",
          type: "number" as const,
          required: true,
          value: property?.subscriptionTenantLimit ?? 50,
          min: 1,
          max: 10000,
          hint: "Subscription pricing is calculated separately for each PG using this capacity.",
        },
      ]
    : []),
  {
    name: "showFullAddressPublicly",
    label: "Show full address on the public PG page",
    type: "checkbox" as const,
    value: property?.showFullAddressPublicly ?? false,
  },
  {
    name: "status",
    label: "Property status",
    type: "select" as const,
    required: true,
    value: property?.status ?? "ACTIVE",
    options: [
      { value: "ACTIVE", label: "Active" },
      { value: "INACTIVE", label: "Inactive" },
    ],
  },
];
const propertyNullable = [
  "addressLine1",
  "addressLine2",
  "locality",
  "city",
  "state",
  "postalCode",
  "locationUrl",
];
export function PropertyForm({
  property,
  canManageCapacity = true,
}: {
  property?: PropertyValues;
  canManageCapacity?: boolean;
}) {
  return (
    <MutationForm
      endpoint={
        property
          ? `/api/partner/properties/${property.id}`
          : "/api/partner/properties"
      }
      fixed={
        property
          ? {
              action: "property",
              ...(!canManageCapacity
                ? { subscriptionTenantLimit: property.subscriptionTenantLimit }
                : {}),
            }
          : {}
      }
      submit={property ? "Save property" : "Add PG property"}
      redirect={property ? undefined : "/partner/properties/:id"}
      fields={propertyFields(property, canManageCapacity)}
      nullable={propertyNullable}
      numeric={["subscriptionTenantLimit"]}
    />
  );
}
export function ListingForm({
  propertyId,
  listing,
}: {
  propertyId: string;
  listing?: Record<string, string | null> | null;
}) {
  return (
    <MutationForm
      endpoint={`/api/partner/properties/${propertyId}`}
      fixed={{ action: "listing" }}
      submit="Save public listing"
      nullable={["publicLocationLabel", "shortDescription", "description"]}
      fields={[
        {
          name: "slug",
          label: "Public URL slug",
          required: true,
          value: listing?.slug ?? undefined,
          pattern: "[a-z0-9]+(-[a-z0-9]+)*",
          hint: "Lowercase letters and hyphens; unique across APNASTAY.",
        },
        {
          name: "publicLocationLabel",
          label: "Public location",
          value: listing?.publicLocationLabel,
          hint: "Example: Baner, Pune. Your street address stays private unless enabled above.",
        },
        {
          name: "shortDescription",
          label: "Short description",
          value: listing?.shortDescription,
          maxLength: 320,
          multiline: true,
        },
        {
          name: "description",
          label: "Full description",
          value: listing?.description,
          maxLength: 12000,
          multiline: true,
        },
      ]}
    />
  );
}
export function OfferingForm({
  propertyId,
  existing,
}: {
  propertyId: string;
  existing?: {
    slug: string;
    name: string;
    sharingCapacity: number;
    monthlyRentPaise: bigint | null;
    dailyRentPaise: bigint | null;
    depositPaise: bigint | null;
    maintenancePaise: bigint | null;
    partnerAvailableBeds: number | null;
    partnerTotalBeds: number | null;
  };
}) {
  const rupees = (value: bigint | null) =>
    value === null
      ? ""
      : `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
  return (
    <MutationForm
      endpoint={`/api/partner/properties/${propertyId}`}
      fixed={{ action: "offering" }}
      submit={existing ? "Update room offering" : "Add room offering"}
      numeric={["sharingCapacity", "availableBeds", "totalBeds"]}
      fields={[
        {
          name: "slug",
          label: "Offering code",
          required: true,
          value: existing?.slug,
          pattern: "[a-z0-9]+(-[a-z0-9]+)*",
          hint: "Example: double-sharing. Keep this stable after creating it.",
        },
        {
          name: "name",
          label: "Room / sharing type",
          required: true,
          value: existing?.name,
        },
        {
          name: "sharingCapacity",
          label: "People sharing a room",
          type: "number",
          required: true,
          value: existing?.sharingCapacity ?? 1,
          min: 1,
          max: 100,
        },
        {
          name: "monthlyRent",
          label: "Monthly rent (₹)",
          required: true,
          value: rupees(existing?.monthlyRentPaise ?? null),
          pattern: "[0-9]+(\\.[0-9]{1,2})?",
        },
        {
          name: "dailyRent",
          label: "Daily rent (₹)",
          required: true,
          value: rupees(existing?.dailyRentPaise ?? null) || "0",
          pattern: "[0-9]+(\\.[0-9]{1,2})?",
        },
        {
          name: "deposit",
          label: "Deposit (₹)",
          required: true,
          value: rupees(existing?.depositPaise ?? null) || "0",
          pattern: "[0-9]+(\\.[0-9]{1,2})?",
        },
        {
          name: "maintenance",
          label: "Monthly maintenance (₹)",
          required: true,
          value: rupees(existing?.maintenancePaise ?? null) || "0",
          pattern: "[0-9]+(\\.[0-9]{1,2})?",
        },
        {
          name: "availableBeds",
          label: "Beds available now",
          type: "number",
          required: true,
          value: existing?.partnerAvailableBeds ?? 0,
          min: 0,
          max: 10000,
        },
        {
          name: "totalBeds",
          label: "Total beds offered",
          type: "number",
          required: true,
          value: existing?.partnerTotalBeds ?? 0,
          min: 0,
          max: 10000,
        },
      ]}
    />
  );
}

export function RoomPricingForm({
  propertyId,
  room,
}: {
  propertyId: string;
  room: {
    id: string;
    kind: "ROOM" | "FLAT";
    monthlyRentPaise: bigint | null;
    dailyRentPaise: bigint | null;
    depositPaise: bigint | null;
    maintenancePaise: bigint | null;
  };
}) {
  const rupees = (value: bigint | null) =>
    value === null
      ? "0"
      : `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
  return (
    <MutationForm
      endpoint={`/api/partner/properties/${propertyId}`}
      fixed={{ action: "room-pricing", roomId: room.id }}
      submit="Save owner pricing"
      fields={[
        {
          name: "kind",
          label: "Accommodation type",
          type: "select",
          required: true,
          value: room.kind,
          options: [
            { value: "ROOM", label: "Room" },
            { value: "FLAT", label: "Flat" },
          ],
        },
        {
          name: "monthlyRent",
          label: "Monthly rent (₹)",
          required: true,
          value: rupees(room.monthlyRentPaise),
          pattern: "[0-9]+(\\.[0-9]{1,2})?",
        },
        {
          name: "dailyRent",
          label: "Daily rent (₹)",
          required: true,
          value: rupees(room.dailyRentPaise),
          pattern: "[0-9]+(\\.[0-9]{1,2})?",
        },
        {
          name: "deposit",
          label: "Deposit (₹)",
          required: true,
          value: rupees(room.depositPaise),
          pattern: "[0-9]+(\\.[0-9]{1,2})?",
        },
        {
          name: "maintenance",
          label: "Monthly maintenance (₹)",
          required: true,
          value: rupees(room.maintenancePaise),
          pattern: "[0-9]+(\\.[0-9]{1,2})?",
        },
      ]}
    />
  );
}
export function AmenityForm({
  propertyId,
  amenities,
  selected,
}: {
  propertyId: string;
  amenities: { id: string; name: string; category: string }[];
  selected: string[];
}) {
  const [message, setMessage] = useState("");
  const router = useRouter();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amenityIds = new FormData(event.currentTarget).getAll("amenityIds");
    const response = await fetch(`/api/partner/properties/${propertyId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "amenities", amenityIds }),
    });
    const body = await response.json();
    setMessage(
      response.ok
        ? "Amenities saved."
        : (body.error ?? "Could not save amenities."),
    );
    if (response.ok) router.refresh();
  }
  return (
    <form className="partner-stack" onSubmit={submit}>
      <div className="partner-check-grid">
        {amenities.map((a) => (
          <label key={a.id}>
            <input
              type="checkbox"
              name="amenityIds"
              value={a.id}
              defaultChecked={selected.includes(a.id)}
            />{" "}
            {a.name}
          </label>
        ))}
      </div>
      <button className="button" type="submit">
        Save amenities
      </button>
      <p role="status">{message}</p>
    </form>
  );
}
export function PartnerAction({
  endpoint,
  body,
  children,
  confirm,
  method = "POST",
}: {
  endpoint: string;
  body?: Record<string, unknown>;
  children: React.ReactNode;
  confirm?: string;
  method?: "POST" | "DELETE";
}) {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const router = useRouter();
  async function run() {
    if (confirm && !window.confirm(confirm)) return;
    setPending(true);
    try {
      const response = await fetch(endpoint, {
        method,
        ...(body
          ? {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }
          : {}),
      });
      const result = await response.json();
      setMessage(response.ok ? "Updated." : (result.error ?? "Action failed."));
      if (response.ok) router.refresh();
    } catch {
      setMessage("Connection interrupted. Refresh and try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <span className="partner-inline-action">
      <button
        type="button"
        className="button button-secondary"
        disabled={pending}
        onClick={run}
      >
        {pending ? "Working…" : children}
      </button>
      {message && <small role="status">{message}</small>}
    </span>
  );
}
export function RegistrationForm() {
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    try {
      const response = await fetch("/api/partner/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          email: form.get("email"),
          serviceMode: form.get("serviceMode"),
        }),
      });
      const body = await response.json();
      setDone(response.ok);
      setMessage(
        response.ok
          ? "Check your email for a single-use verification link. After verification, sign in to create your organization."
          : (body.error ?? "Registration could not be completed."),
      );
    } catch {
      setMessage("Connection interrupted. Please try again.");
    } finally {
      setPending(false);
    }
  }
  return done ? (
    <p className="form-success" role="status">
      {message}
    </p>
  ) : (
    <form className="form-stack" onSubmit={submit} aria-busy={pending}>
      <fieldset className="partner-service-options">
        <legend>Choose how you want to use APNASTAY</legend>
        <label>
          <input type="radio" name="serviceMode" value="MANAGEMENT" required />
          <span>
            <strong>Listing + Management</strong>
            <small>
              List your PG and manage residents, bookings, rent and daily
              operations.
            </small>
          </span>
        </label>
        <label>
          <input
            type="radio"
            name="serviceMode"
            value="LISTING_ONLY"
            required
          />
          <span>
            <strong>Listing + Enquiries</strong>
            <small>
              List your PG, receive enquiries and follow up with prospects
              directly.
            </small>
          </span>
        </label>
      </fieldset>
      <label className="form-field">
        Your name
        <input
          className="input"
          name="name"
          required
          minLength={2}
          maxLength={120}
        />
      </label>
      <label className="form-field">
        Business email
        <input
          className="input"
          name="email"
          type="email"
          required
          maxLength={254}
        />
      </label>
      <button className="button" type="submit" disabled={pending}>
        Create Partner account
      </button>
      <p className="form-error" role="status">
        {message}
      </p>
    </form>
  );
}

export function MediaUploadForm({
  propertyId,
  endpoint = `/api/partner/properties/${propertyId}/media`,
}: {
  propertyId: string;
  endpoint?: string;
}) {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const router = useRouter();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("image");
    if (!(file instanceof File)) return;
    setPending(true);
    setMessage("");
    try {
      await uploadPropertyPhoto(endpoint, file, {
        altText: String(form.get("altText") ?? ""),
        category: form.get("category") as PhotoDetails["category"],
        isCover: form.get("isCover") === "on",
      });
      setMessage("Image added.");
      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Image could not be uploaded.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <form className="partner-stack" onSubmit={submit} aria-busy={pending}>
      <label>
        Image (JPEG or PNG, up to 10 MB)
        <input
          type="file"
          name="image"
          accept="image/jpeg,image/png"
          required
        />
      </label>
      <label>
        Describe the image
        <input className="input" name="altText" required maxLength={320} />
      </label>
      <label>
        Category
        <select className="input" name="category" defaultValue="ROOM">
          <option value="EXTERIOR">Exterior</option>
          <option value="ROOM">Room</option>
          <option value="COMMON_AREA">Common area</option>
          <option value="KITCHEN">Kitchen</option>
          <option value="BATHROOM">Bathroom</option>
          <option value="AMENITY">Amenity</option>
          <option value="OTHER">Other</option>
        </select>
      </label>
      <label>
        <input type="checkbox" name="isCover" /> Use as cover image
      </label>
      <button className="button" type="submit" disabled={pending}>
        {pending ? "Uploading…" : "Upload image"}
      </button>
      <p role="status">{message}</p>
    </form>
  );
}
