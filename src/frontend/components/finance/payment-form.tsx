"use client";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatPaise, parseAmount, rupeesInput } from "@/shared/money";
export type PaymentInvoiceOption = {
  id: string;
  number: string;
  accountId: string;
  account: string;
  occupant: string;
  period: string;
  outstanding: string;
};
export function PaymentForm({
  accounts,
  invoices,
  today,
  payment,
}: {
  accounts: { id: string; name: string }[];
  invoices: PaymentInvoiceOption[];
  today: string;
  payment?: { id: string; payerId: string; available: string };
}) {
  const [payer, setPayer] = useState(payment?.payerId ?? accounts[0]?.id ?? ""),
    [thirdParty, setThirdParty] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState<string | null>(null);
  const key = useRef<string | null>(null),
    router = useRouter();
  const eligible = invoices.filter((i) => thirdParty || i.accountId === payer);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPending(true);
    const form = new FormData(event.currentTarget);
    try {
      const amount = payment
        ? BigInt(payment.available)
        : parseAmount(String(form.get("amount")));
      const allocations = eligible.flatMap((i) => {
        const value = String(form.get(`allocation-${i.id}`) ?? "").trim();
        if (!value) return [];
        const parsed = parseAmount(value);
        if (parsed > BigInt(i.outstanding))
          throw new Error(
            "An allocation exceeds the invoice's outstanding balance.",
          );
        return [{ invoiceId: i.id, amount: value }];
      });
      if (
        allocations.reduce((sum, a) => sum + parseAmount(a.amount), 0n) > amount
      )
        throw new Error("Allocations exceed the payment's available amount.");
      key.current ??= crypto.randomUUID();
      const payload = payment
        ? {
            action: "payment.allocate",
            key: key.current,
            id: payment.id,
            allocations,
            allowThirdParty: thirdParty,
          }
        : {
            action: "payment.record",
            key: key.current,
            payerBillingAccountId: payer,
            amount: String(form.get("amount")),
            date: String(form.get("date")),
            method: String(form.get("method")),
            reference: String(form.get("reference")),
            notes: String(form.get("notes")),
            allocations,
            allowThirdParty: thirdParty,
          };
      const response = await fetch("/api/admin/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error ?? "Unable to record this payment.");
      setSaved(result.id);
      key.current = null;
      router.refresh();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Connection interrupted. Retry with the same details to check this payment.",
      );
    } finally {
      setPending(false);
    }
  }
  if (saved)
    return (
      <div className="finance-payment-result" role="status">
        <h2>{payment ? "Payment allocated" : "Payment recorded"}</h2>
        <p>The invoice balances have updated.</p>
        <Link
          className="admin-button primary"
          href={`/admin/payments/receipts/${saved}`}
        >
          Open receipt
        </Link>
      </div>
    );
  return (
    <form className="admin-form finance-payment-form" onSubmit={submit}>
      <fieldset>
        <legend>
          {payment
            ? `Allocate available credit: ${formatPaise(BigInt(payment.available))}`
            : "Record money received"}
        </legend>
        <div className="admin-fields">
          <label>
            Payer
            <select
              required
              value={payer}
              disabled={Boolean(payment)}
              onChange={(e) => setPayer(e.target.value)}
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          {!payment && (
            <>
              <label>
                Amount (INR rupees)
                <input
                  required
                  name="amount"
                  inputMode="decimal"
                  pattern="[0-9]{1,9}(\.[0-9]{1,2})?"
                  placeholder="12500.50"
                />
              </label>
              <label>
                Payment date
                <input
                  type="date"
                  name="date"
                  required
                  defaultValue={today}
                  max={today}
                />
              </label>
              <label>
                Payment method
                <select name="method" required>
                  <option value="CASH">Cash</option>
                  <option value="BANK_TRANSFER">Bank transfer</option>
                  <option value="UPI_MANUAL">UPI · manually recorded</option>
                  <option value="CHEQUE">Cheque</option>
                  <option value="OTHER">Other</option>
                </select>
              </label>
              <label>
                Payment reference (optional)
                <input name="reference" maxLength={160} />
              </label>
              <label>
                Notes (optional)
                <input name="notes" maxLength={1000} />
              </label>
            </>
          )}
        </div>
      </fieldset>
      <fieldset>
        <legend>Allocate to outstanding invoices</legend>
        <p className="admin-help">
          Leave an amount blank to keep that invoice unchanged. Unallocated
          money remains visible as account credit.
        </p>
        <label className="admin-check">
          <input
            type="checkbox"
            checked={thirdParty}
            onChange={(e) => setThirdParty(e.target.checked)}
          />
          This payer is paying on behalf of another responsible account.
        </label>
        {eligible.length ? (
          eligible.map((i) => (
            <div className="finance-allocation-row" key={i.id}>
              <div>
                <strong>{i.number}</strong>
                <small>
                  Occupant: {i.occupant} · {i.period}
                </small>
                <small>
                  Responsible account: {i.account} · Outstanding{" "}
                  {formatPaise(BigInt(i.outstanding))}
                </small>
              </div>
              <label>
                Allocate (INR rupees)
                <input
                  name={`allocation-${i.id}`}
                  aria-label={`Allocate to ${i.number}`}
                  inputMode="decimal"
                  pattern="[0-9]{1,9}(\.[0-9]{1,2})?"
                  placeholder={rupeesInput(BigInt(i.outstanding))}
                />
              </label>
            </div>
          ))
        ) : (
          <p className="finance-notice">
            No eligible outstanding invoices in this selection. A new payment
            can remain unallocated.
          </p>
        )}
      </fieldset>
      <p className="admin-help">
        Admin recorded: submit only after checking that funds were received. No
        gateway verification is performed.
      </p>
      <button
        className="admin-button primary"
        type="submit"
        disabled={pending || !payer}
      >
        {pending ? "Saving…" : payment ? "Allocate payment" : "Record payment"}
      </button>
      <p role="alert">{error}</p>
    </form>
  );
}
