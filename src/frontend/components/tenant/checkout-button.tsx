"use client";

import { useState } from "react";

export function CheckoutButton({ invoiceId }: { invoiceId: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <div>
      <button
        type="button"
        className="tenant-button primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMessage("");
          try {
            const response = await fetch("/api/tenant/checkout", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ invoiceId }),
            });
            const result = await response.json().catch(() => null);
            if (!response.ok || typeof result?.url !== "string")
              throw new Error(result?.error ?? "Could not open checkout.");
            window.location.assign(result.url);
          } catch (error) {
            setMessage(
              error instanceof Error
                ? error.message
                : "Could not open checkout.",
            );
            setBusy(false);
          }
        }}
      >
        {busy ? "Opening checkout…" : "Pay online"}
      </button>
      {message && <p role="alert">{message}</p>}
    </div>
  );
}
