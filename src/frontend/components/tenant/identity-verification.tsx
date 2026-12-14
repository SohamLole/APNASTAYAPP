"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Availability = {
  digiLocker: boolean;
  uidaiOffline: boolean;
  pan: boolean;
  developmentMock: boolean;
};

async function responseJson(response: Response) {
  const result = (await response.json()) as {
    error?: string;
    redirectTo?: string;
  };
  if (!response.ok)
    throw new Error(result.error || "Verification could not be completed.");
  return result;
}

export function IdentityVerificationActions({
  availability,
}: {
  availability: Availability;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function startDigiLocker(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending("digilocker");
    setMessage("");
    try {
      const result = await responseJson(
        await fetch("/api/identity/digilocker/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ consent: true }),
        }),
      );
      if (!result.redirectTo) throw new Error("Verification is unavailable.");
      window.location.assign(result.redirectTo);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Try again.");
      setPending(null);
    }
  }

  async function submitOffline(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending("uidai");
    setMessage("");
    const form = event.currentTarget;
    try {
      await responseJson(
        await fetch("/api/identity/uidai-offline", {
          method: "POST",
          body: new FormData(form),
        }),
      );
      form.reset();
      setMessage("Offline e-KYC processed. Your status has been updated.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Try again.");
    } finally {
      setPending(null);
    }
  }

  async function runDevelopmentMock() {
    setPending("mock");
    setMessage("");
    try {
      await responseJson(
        await fetch("/api/identity/development-mock", { method: "POST" }),
      );
      setMessage(
        "DEVELOPMENT MOCK recorded. It is not government verification.",
      );
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Try again.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="identity-actions">
      {availability.digiLocker ? (
        <form onSubmit={startDigiLocker}>
          <p>
            DigiLocker will share your registered name, date of birth when
            available, and metadata for the configured issuer-authenticated
            document. APNASTAY does not retain the provider access token.
          </p>
          <label className="identity-consent">
            <input type="checkbox" required />I consent to APNASTAY requesting
            this limited DigiLocker data.
          </label>
          <button className="tenant-button primary" disabled={pending !== null}>
            {pending === "digilocker"
              ? "Opening DigiLocker…"
              : "Verify with DigiLocker"}
          </button>
        </form>
      ) : (
        <p className="form-guidance">
          DigiLocker verification is unavailable until APNASTAY requester
          approval and credentials are configured.
        </p>
      )}

      {availability.uidaiOffline ? (
        <details>
          <summary>Use UIDAI Aadhaar Paperless Offline e-KYC</summary>
          <form className="tenant-form compact" onSubmit={submitOffline}>
            <p className="privacy-note">
              Upload the original password-protected ZIP from UIDAI. APNASTAY
              validates its digital signature, retains only the minimum result,
              and does not retain the ZIP or share code.
            </p>
            <label>
              Offline e-KYC ZIP
              <input
                name="package"
                type="file"
                accept=".zip,application/zip,application/x-zip-compressed"
                required
              />
              <small>Original encrypted ZIP, maximum 5 MB.</small>
            </label>
            <label>
              Share code
              <input
                name="shareCode"
                type="password"
                minLength={4}
                maxLength={64}
                autoComplete="off"
                required
              />
            </label>
            <label className="identity-consent">
              <input name="consent" type="checkbox" value="yes" required />I
              consent to one-time processing of this package for identity
              verification.
            </label>
            <button
              className="tenant-button primary"
              disabled={pending !== null}
            >
              {pending === "uidai" ? "Validating…" : "Validate offline e-KYC"}
            </button>
          </form>
        </details>
      ) : (
        <p className="form-guidance">
          UIDAI Offline e-KYC is unavailable until the legal/OVSE review and
          current official signing certificate are configured.
        </p>
      )}

      {availability.developmentMock && (
        <div className="development-mock-callout">
          <strong>DEVELOPMENT MOCK</strong>
          <p>
            Exercises the identity UI only. It never creates government-backed
            assurance or any Aadhaar/PAN identifier.
          </p>
          <button
            type="button"
            className="tenant-button subtle"
            disabled={pending !== null}
            onClick={runDevelopmentMock}
          >
            {pending === "mock" ? "Recording…" : "Run development mock"}
          </button>
        </div>
      )}
      <p role="status">{message}</p>
    </div>
  );
}
