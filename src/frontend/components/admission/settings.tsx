"use client";
import { useEffect, useState, type FormEvent } from "react";
import { ScanUpload } from "./scan-upload";
import "@/frontend/styles/admission.css";
type Settings = {
  terms: string;
  revision: number;
  ownerName: string;
  phone: string;
  email: string | null;
  ownerPhotoId: string | null;
  ownerSignatureId: string | null;
};
export function AdmissionSettings({ propertyId }: { propertyId: string }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    let active = true;
    fetch(`/api/admission/properties/${propertyId}`)
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        if (active) {
          setSettings(body);
          setLoaded(true);
        }
      })
      .catch((e) => {
        if (active) setMessage(e.message);
      });
    return () => {
      active = false;
    };
  }, [propertyId]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch(`/api/admission/properties/${propertyId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...Object.fromEntries(form),
          revision: settings?.revision ?? 0,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setSettings(body);
      setMessage(
        "Saved. New registrations will see these terms. Previously accepted terms remain on record.",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="admin-panel sa-panel partner-card admission-settings">
      <h2>Tenant registration & terms</h2>
      <p>
        These terms apply only to this PG. Tenants must complete the form and
        agree before activating their account. Only a super-admin or business
        owner can edit this section.
      </p>
      {loaded ? (
        <>
          <form onSubmit={save}>
            <label>
              Owner / authorized signatory name
              <input
                name="ownerName"
                defaultValue={settings?.ownerName}
                required
                maxLength={160}
              />
            </label>
            <label>
              PG phone number
              <input
                name="phone"
                type="tel"
                defaultValue={settings?.phone}
                required
                maxLength={30}
              />
            </label>
            <label>
              PG email address (optional)
              <input
                name="email"
                type="email"
                defaultValue={settings?.email ?? ""}
                maxLength={254}
              />
            </label>
            <label>
              Full terms and conditions
              <textarea
                name="terms"
                defaultValue={settings?.terms}
                required
                minLength={10}
                maxLength={50000}
                rows={16}
              />
            </label>
            <p>
              Tenants see the entire text with its version number. Saving an
              edit creates a new version.
            </p>
            <button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save terms & owner details"}
            </button>
          </form>
          {settings && (
            <div>
              <ScanUpload
                slot="owner-signature"
                label="Owner's scanned signature"
                propertyId={propertyId}
                existingId={settings.ownerSignatureId ?? undefined}
                inline
                onUploaded={(id) =>
                  setSettings((s) => s && { ...s, ownerSignatureId: id })
                }
              />
            </div>
          )}
        </>
      ) : (
        <p>{message ? "Settings are unavailable." : "Loading settings…"}</p>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
