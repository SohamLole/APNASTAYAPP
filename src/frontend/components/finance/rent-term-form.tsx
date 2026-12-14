"use client";
import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
export function RentTermForm({
  tenancyId,
  accounts,
  effectiveFrom,
}: {
  tenancyId: string;
  accounts: { id: string; name: string }[];
  effectiveFrom: string;
}) {
  const key = useRef<string | null>(null),
    router = useRouter();
  const [message, setMessage] = useState(""),
    [pending, setPending] = useState(false),
    [failed, setFailed] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setFailed(false);
    setMessage("");
    const form = new FormData(e.currentTarget);
    try {
      key.current ??= crypto.randomUUID();
      const responsibilities = [1, 2].flatMap((index) => {
        const id = String(form.get(`account${index}`) ?? "");
        return id
          ? [
              {
                billingAccountId: id,
                amount: String(form.get(`amount${index}`)),
              },
            ]
          : [];
      });
      const response = await fetch("/api/admin/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "rent.term",
          key: key.current,
          tenancyId,
          effectiveFrom: String(form.get("effectiveFrom")),
          amount: String(form.get("amount")),
          responsibilities,
          reason: String(form.get("reason")),
        }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error ?? "Unable to save rent terms.");
      key.current = null;
      setMessage("Rent agreement saved.");
      router.refresh();
    } catch (e) {
      setFailed(true);
      setMessage(
        e instanceof Error
          ? e.message
          : "Connection interrupted. Retry with the same details.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <form className="admin-form" onSubmit={submit}>
      <div className="admin-fields">
        <label>
          Agreed monthly rent (INR rupees)
          <input
            name="amount"
            inputMode="decimal"
            required
            pattern="[0-9]{1,9}(\.[0-9]{1,2})?"
          />
        </label>
        <label>
          Effective from
          <input
            name="effectiveFrom"
            type="date"
            required
            defaultValue={effectiveFrom}
          />
        </label>
        {[1, 2].map((index) => (
          <div key={index}>
            <label>
              {index === 1
                ? "Primary responsible account"
                : "Second account (optional)"}
              <select name={`account${index}`} required={index === 1}>
                <option value="">Choose account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Monthly responsibility {index} (INR rupees)
              <input
                name={`amount${index}`}
                inputMode="decimal"
                required={index === 1}
                pattern="[0-9]{1,9}(\.[0-9]{1,2})?"
              />
            </label>
          </div>
        ))}
        <label>
          Agreement / revision reason
          <input required name="reason" minLength={3} maxLength={500} />
        </label>
      </div>
      <p className="admin-help">
        Responsibilities must sum exactly to the agreed rent. Revisions start on
        the first of a future month; existing invoices keep their original
        amounts.
      </p>
      <button type="submit" disabled={pending} className="admin-button primary">
        {pending ? "Saving…" : "Save rent agreement"}
      </button>
      <p role={failed ? "alert" : "status"}>{message}</p>
    </form>
  );
}
