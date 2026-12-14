"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { admissionInput } from "@/domain/admission/schema";
import { ScanUpload } from "./scan-upload";
import "@/frontend/styles/admission.css";

type Context = {
  token: string;
  kind: string;
  name: string;
  propertyName?: string;
  terms: string | null;
  revision: number | null;
  ownershipType?: "APNASTAY" | "PARTNER";
  businessName?: string;
  propertyAddress?: string;
  propertyPhone?: string | null;
  propertyEmail?: string | null;
  ownerName?: string | null;
  reference?: string;
  bedLabel?: string;
  joiningDate?: string | null;
};
export function ActivationForm() {
  const token = useRef("");
  const [context, setContext] = useState<Context | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [complete, setComplete] = useState(false);
  const [same, setSame] = useState(false);
  const [address, setAddress] = useState("");
  const [uploads, setUploads] = useState<Record<string, string>>({});
  async function load() {
    try {
      const response = await fetch("/api/admission/context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token.current }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          "This invitation is invalid, expired or already used. Ask your contact to resend it.",
        );
      setError("");
      setContext({ ...body, token: token.current });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load invitation.");
    }
  }
  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get(
      "token",
    );
    if (value) token.current = value;
    window.history.replaceState(null, "", window.location.pathname);
    const initialLoad = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(initialLoad);
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const payload: Record<string, unknown> = {
      token: token.current,
      password: form.get("password"),
    };
    if (context?.kind === "TENANT") {
      const raw = Object.fromEntries(
        [...form.entries()].filter(
          ([key]) => !["password", "agreed"].includes(key),
        ),
      );
      const parsed = admissionInput.safeParse({
        ...raw,
        previousAddress: same ? address : raw.previousAddress,
        ...uploads,
        termsRevision: context.revision,
        agreed: form.get("agreed") === "on",
      });
      if (!parsed.success) {
        setError(
          parsed.error.issues
            .map((i) => `${i.path.join(" ")}: ${i.message}`)
            .join(" · "),
        );
        return;
      }
      payload.admission = parsed.data;
    }
    setPending(true);
    try {
      const response = await fetch("/api/invitations/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setComplete(true);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not activate. Please try again.",
      );
    } finally {
      setPending(false);
    }
  }
  if (complete)
    return (
      <div role="status">
        <p>
          Your account is activated. Your registration and agreement have been
          saved.
        </p>
        <Link href="/login">Continue to login</Link>
      </div>
    );
  if (!context)
    return (
      <div>
        <p role={error ? "alert" : "status"}>
          {error || "Loading your invitation…"}
        </p>
        {error && (
          <button type="button" onClick={load}>
            Retry
          </button>
        )}
      </div>
    );
  const tenant = context.kind === "TENANT";
  const scan = (
    slot: "photo" | "signature" | "aadhaar" | "employment",
    label: string,
    key: string,
  ) => (
    <ScanUpload
      slot={slot}
      label={label}
      token={context.token}
      inline={slot === "photo" || slot === "signature"}
      presentation={
        slot === "photo"
          ? "portrait"
          : slot === "signature"
            ? "signature"
            : undefined
      }
      onUploaded={(id) => setUploads((v) => ({ ...v, [key]: id }))}
    />
  );
  return (
    <form
      className={tenant ? "admission-form" : "form-stack"}
      onSubmit={submit}
      aria-busy={pending}
    >
      {tenant && (
        <>
          <section
            className="admission-paper admission-main-sheet"
            aria-label="Tenant information record"
          >
            <header className="admission-letterhead">
              {context.ownershipType !== "PARTNER" && (
                <Image
                  src="/brand/apnastay-logo.png"
                  alt="ApnaStay PG Services"
                  width={96}
                  height={96}
                  className="admission-letterhead-logo"
                />
              )}
              <div>
                <p className="admission-brand">
                  {context.businessName ||
                    (context.ownershipType === "PARTNER"
                      ? context.propertyName
                      : "ApnaStay")}
                </p>
                <p className="admission-property-name">
                  {context.propertyName}
                </p>
                {context.propertyAddress && <p>{context.propertyAddress}</p>}
                {(context.propertyPhone || context.propertyEmail) && (
                  <p>
                    {[context.propertyPhone, context.propertyEmail]
                      .filter(Boolean)
                      .join("  |  ")}
                  </p>
                )}
              </div>
            </header>
            <div className="admission-document-title">
              <h2>TENANT INFORMATION RECORD</h2>
              <p>Resident registration particulars for police records</p>
            </div>
            <dl className="admission-record-meta">
              <div>
                <dt>Record</dt>
                <dd>{context.reference || "Pending"}</dd>
              </div>
              <div>
                <dt>Bed</dt>
                <dd>{context.bedLabel || "Not assigned"}</dd>
              </div>
              <div>
                <dt>Joining</dt>
                <dd>{context.joiningDate || "Not recorded"}</dd>
              </div>
            </dl>
            <fieldset>
              <legend>01&nbsp; Personal information</legend>
              <div className="admission-personal-grid">
                <div className="admission-identity-fields">
                  <label className="admission-full-width">
                    Full name
                    <input
                      name="fullName"
                      defaultValue={context.name}
                      required
                      maxLength={120}
                      autoComplete="name"
                    />
                  </label>
                  <label>
                    Phone number
                    <input
                      name="phone"
                      type="tel"
                      required
                      maxLength={30}
                      autoComplete="tel"
                    />
                  </label>
                  <label>
                    Date of birth
                    <input
                      name="dateOfBirth"
                      type="date"
                      required
                      max={new Date().toISOString().slice(0, 10)}
                    />
                  </label>
                  <label className="admission-full-width">
                    Aadhaar number
                    <input
                      name="aadhaarNumber"
                      inputMode="numeric"
                      pattern="[2-9][0-9]{11}"
                      minLength={12}
                      maxLength={12}
                      required
                      autoComplete="off"
                    />
                  </label>
                </div>
                {scan("photo", "Passport-size photograph", "photoId")}
              </div>
              <label>
                Permanent address
                <textarea
                  name="permanentAddress"
                  aria-label="Permanent address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  required
                  maxLength={1000}
                  rows={2}
                />
              </label>
              <label className="admission-check">
                <input
                  type="checkbox"
                  checked={same}
                  onChange={(e) => setSame(e.target.checked)}
                />
                Previous address is the same as permanent address
              </label>
              <label>
                Previous address
                <textarea
                  name="previousAddress"
                  aria-label="Previous address"
                  key={String(same)}
                  value={same ? address : undefined}
                  readOnly={same}
                  required
                  maxLength={1000}
                  rows={2}
                />
              </label>
            </fieldset>
            <fieldset>
              <legend>02&nbsp; Company information</legend>
              <div className="admission-company-grid">
                <label>
                  Company name
                  <input name="companyName" required maxLength={160} />
                </label>
                <label>
                  Your designation
                  <input name="designation" required maxLength={120} />
                </label>
                <label className="admission-full-width">
                  Company address
                  <textarea
                    name="companyAddress"
                    required
                    maxLength={1000}
                    rows={2}
                  />
                </label>
                <label>
                  Company phone number
                  <input
                    name="companyPhone"
                    type="tel"
                    required
                    maxLength={30}
                  />
                </label>
                <label>
                  Company email address
                  <input
                    name="companyEmail"
                    type="email"
                    required
                    maxLength={254}
                  />
                </label>
              </div>
            </fieldset>
            <div className="admission-signature-grid">
              {scan("signature", "Your scanned signature", "signatureId")}
              <div className="admission-signatory-reserved">
                <span>Property signatory</span>
                <div>{context.ownerName || "Property representative"}</div>
                <small>Completed by the property representative.</small>
              </div>
            </div>
            <footer className="admission-document-footer">
              <div>
                <strong>APNASTAY REGISTRATION</strong>
                <span>
                  Complete the attachments and terms below before activation.
                </span>
              </div>
              <div className="admission-document-seal">
                <strong>ApnaStay</strong>
                <span>DOCUMENT SEAL</span>
                <small>Unsigned · certificate required</small>
              </div>
            </footer>
          </section>
          <section
            className="admission-paper admission-attachment-sheet"
            aria-labelledby="admission-aadhaar-title"
          >
            <header className="admission-attachment-heading">
              <h2 id="admission-aadhaar-title">AADHAAR DOCUMENT</h2>
              <p>
                {context.name} · {context.propertyName}
              </p>
            </header>
            <p className="admission-note">
              Upload a legible image containing both sides of your Aadhaar. Your
              scan can be viewed using the link after upload.
            </p>
            {scan(
              "aadhaar",
              "Aadhaar scan (both sides in one image)",
              "aadhaarPhotoId",
            )}
          </section>
          <section
            className="admission-paper admission-attachment-sheet"
            aria-labelledby="admission-employment-title"
          >
            <header className="admission-attachment-heading">
              <h2 id="admission-employment-title">EMPLOYMENT DOCUMENT</h2>
              <p>
                {context.name} · {context.propertyName}
              </p>
            </header>
            {scan(
              "employment",
              "Company ID, joining letter or joining email scan",
              "employmentPhotoId",
            )}
          </section>
          <section className="admission-paper admission-consent-sheet">
            <fieldset>
              <legend>03&nbsp; Terms and conditions</legend>
              {context.terms ? (
                <>
                  <p>
                    Terms for {context.propertyName} · version{" "}
                    {context.revision}
                  </p>
                  <div className="admission-terms">{context.terms}</div>
                  <label className="admission-check">
                    <input
                      key={context.revision}
                      type="checkbox"
                      name="agreed"
                      required
                    />
                    I have read and agree to all the terms and conditions shown
                    above.
                  </label>
                </>
              ) : (
                <p role="alert">
                  The owner has not published the terms for this PG. Please
                  contact the admin before activating your account.
                </p>
              )}
              <button type="button" className="text-link" onClick={load}>
                Refresh terms
              </button>
            </fieldset>
          </section>
        </>
      )}
      <div className={tenant ? "admission-activation" : undefined}>
        <label>
          Choose your password
          <input
            name="password"
            type="password"
            required
            minLength={15}
            maxLength={128}
            autoComplete="new-password"
          />
        </label>
        <p className="admission-note">Use 15–128 characters.</p>
        <p role="alert" className="form-error">
          {error}
        </p>
        <button
          className="button button-primary"
          disabled={
            pending ||
            (tenant &&
              (!context.terms ||
                Object.values(uploads).filter(Boolean).length !== 4))
          }
          type="submit"
        >
          {pending
            ? "Activating…"
            : tenant
              ? "Submit form, agree & activate account"
              : "Verify email & activate"}
        </button>
      </div>
    </form>
  );
}
