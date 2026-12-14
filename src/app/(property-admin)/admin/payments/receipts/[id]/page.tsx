import Link from "next/link";
import { notFound } from "next/navigation";
import { getReceipt, accountName } from "@/server/repositories/finance";
import { AccessError } from "@/server/security/errors";
import { PageHeader, Day, Status } from "@/frontend/components/admin/ui";
import { FinanceForm, reasonField } from "@/frontend/components/finance/ui";
import { PrintButton } from "@/frontend/components/finance/print-button";
import { formatPaise, sumPaise } from "@/shared/money";
import { label } from "@/domain/admin/domain";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const payment = await getReceipt(id).catch((e) => {
    if (e instanceof AccessError && e.status === 404) notFound();
    throw e;
  });
  return (
    <>
      <PageHeader
        title={payment.receiptNumber}
        description={`Payment receipt · ${payment.property.name}`}
      />
      <div className="finance-actions">
        <Link className="admin-button" href="/admin/payments">
          Back to payments
        </Link>
        <PrintButton />
        {payment.state === "CONFIRMED" &&
          payment.balance!.unallocatedPaise > 0n && (
            <Link
              className="admin-button primary"
              href={`/admin/payments/record?payment=${payment.id}`}
            >
              Allocate available credit
            </Link>
          )}
      </div>
      <article className="admin-panel finance-document">
        {payment.property.isDevelopmentFixture && (
          <p className="finance-notice">
            Fictional development payment · no real money received.
          </p>
        )}
        <header className="section-heading">
          <h2>Receipt</h2>
          <Status value={payment.state} />
        </header>
        <p>
          {payment.source === "RAZORPAY"
            ? "Payment confirmed by Razorpay."
            : "Payment recorded by the property team."}
        </p>
        <dl>
          <div>
            <dt>Payer</dt>
            <dd>{accountName(payment.payer)}</dd>
          </div>
          <div>
            <dt>Amount received (INR)</dt>
            <dd>{formatPaise(payment.amountPaise)}</dd>
          </div>
          <div>
            <dt>Payment date</dt>
            <dd>
              <Day value={payment.paymentDate} />
            </dd>
          </div>
          <div>
            <dt>Method / reference</dt>
            <dd>
              {label(payment.method)} ·{" "}
              {payment.reference || "No reference recorded"}
            </dd>
          </div>
          <div>
            <dt>Applied to invoices</dt>
            <dd>{formatPaise(payment.balance!.allocatedPaise)}</dd>
          </div>
          <div>
            <dt>Unallocated credit</dt>
            <dd>{formatPaise(payment.balance!.unallocatedPaise)}</dd>
          </div>
        </dl>
        {payment.notes && <p>{payment.notes}</p>}
        {payment.reversalReason && (
          <p>Reversal reason: {payment.reversalReason}</p>
        )}
        <section>
          <h2>Invoice allocations</h2>
          {payment.allocations.length ? (
            <table className="finance-table">
              <thead>
                <tr>
                  {[
                    "Invoice",
                    "Occupant / responsibility",
                    "Period",
                    "Amount",
                    "Status",
                  ].map((h) => (
                    <th scope="col" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {payment.allocations.map((a) => (
                  <tr key={a.id}>
                    <td data-label="Invoice">
                      <Link href={`/admin/payments/invoices/${a.invoice.id}`}>
                        {a.invoice.invoiceNumber}
                      </Link>
                      <small>{label(a.invoice.type)}</small>
                    </td>
                    <td data-label="Occupant">
                      <span>
                        {a.invoice.tenancy?.tenant.user.name ??
                          "Account charge"}
                      </span>
                      <small>
                        Owed by {accountName(a.invoice.billingAccount)}
                      </small>
                    </td>
                    <td data-label="Period">
                      <Day value={a.invoice.periodStart} />
                    </td>
                    <td data-label="Amount">{formatPaise(a.amountPaise)}</td>
                    <td data-label="Status">
                      <Status
                        value={
                          a.reversedAt || payment.state === "REVERSED"
                            ? "REVERSED"
                            : "CONFIRMED"
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>
              This payment is unallocated. It remains visible until reconciled.
            </p>
          )}
        </section>
        {payment.allocations
          .filter((a) => a.invoice.type === "SECURITY_DEPOSIT")
          .map((a) => (
            <section key={a.id}>
              <h2>Security deposit</h2>
              <p>
                Deposit payer and refund recipient:{" "}
                <strong>{accountName(payment.payer)}</strong>
              </p>
              <p>
                Held:{" "}
                {formatPaise(
                  payment.state === "CONFIRMED" && !a.reversedAt
                    ? a.amountPaise -
                        sumPaise(a.depositMovements.map((m) => m.amountPaise))
                    : 0n,
                )}
              </p>
              {a.depositMovements.map((m) => (
                <p key={m.id}>
                  {label(m.kind)} · {formatPaise(m.amountPaise)} ·{" "}
                  <Day value={m.date} /> · {m.reason}
                  {m.recipient && ` · ${accountName(m.recipient)}`}
                </p>
              ))}
            </section>
          ))}
      </article>
      {payment.state === "CONFIRMED" && (
        <details className="finance-disclosure">
          <summary>Correct this payment</summary>
          <p className="admin-help">
            Reversing preserves the original receipt and reopens the settled
            invoice balances. A payment with deposit settlement history cannot
            be reversed here.
          </p>
          <FinanceForm
            fixed={{ action: "payment.reverse", id }}
            fields={[reasonField]}
            submit="Reverse payment"
          />
          {payment.allocations
            .filter((a) => !a.reversedAt && !a.depositMovements.length)
            .map((a) => (
              <details className="finance-disclosure" key={a.id}>
                <summary>
                  Release allocation to {a.invoice.invoiceNumber}
                </summary>
                <FinanceForm
                  fixed={{ action: "allocation.reverse", id: a.id }}
                  fields={[reasonField]}
                  submit="Reverse allocation"
                />
              </details>
            ))}
        </details>
      )}
    </>
  );
}
