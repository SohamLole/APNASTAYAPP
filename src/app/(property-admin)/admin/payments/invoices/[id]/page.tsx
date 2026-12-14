import Link from "next/link";
import { notFound } from "next/navigation";
import { getInvoice, accountName } from "@/server/repositories/finance";
import { AccessError } from "@/server/security/errors";
import { PageHeader, Day, Status } from "@/frontend/components/admin/ui";
import {
  FinanceForm,
  moneyField,
  reasonField,
  referenceField,
} from "@/frontend/components/finance/ui";
import { PrintButton } from "@/frontend/components/finance/print-button";
import { formatPaise } from "@/shared/money";
import { day, shiftDays } from "@/domain/billing/domain";
import { label } from "@/domain/admin/domain";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const invoice = await getInvoice(id).catch((e) => {
    if (e instanceof AccessError && e.status === 404) notFound();
    throw e;
  });
  return (
    <>
      <PageHeader
        title={invoice.invoiceNumber}
        description={`${label(invoice.type)} invoice · ${invoice.property.name}`}
      />
      <div className="finance-actions">
        <Link href="/admin/payments" className="admin-button">
          Back to payments
        </Link>
        <PrintButton />
        {invoice.state === "ISSUED" &&
          invoice.balance!.outstandingPaise > 0n && (
            <Link
              className="admin-button primary"
              href={`/admin/payments/record?q=${encodeURIComponent(invoice.invoiceNumber)}`}
            >
              Record payment
            </Link>
          )}
      </div>
      <article className="admin-panel finance-document">
        {invoice.property.isDevelopmentFixture && (
          <p className="finance-notice">
            Fictional development invoice · no real business or tax details.
          </p>
        )}
        <header className="section-heading">
          <h2>Invoice</h2>
          <Status value={invoice.balance!.status} />
        </header>
        <dl>
          <div>
            <dt>Invoice to / responsible account</dt>
            <dd>{accountName(invoice.billingAccount)}</dd>
          </div>
          <div>
            <dt>Occupant</dt>
            <dd>
              {invoice.tenancy?.tenant.user.name ?? "Account-level charge"}
            </dd>
          </div>
          <div>
            <dt>Billing period</dt>
            <dd>
              <Day value={invoice.periodStart} /> –{" "}
              <Day value={shiftDays(day(invoice.periodEnd), -1)} />
            </dd>
          </div>
          <div>
            <dt>Issued / due</dt>
            <dd>
              <Day value={invoice.issueDate} /> /{" "}
              <Day value={invoice.dueDate} />
            </dd>
          </div>
        </dl>
        <section>
          <h2>Charges</h2>
          <table className="finance-table">
            <thead>
              <tr>
                <th scope="col">Description</th>
                <th scope="col">Quantity</th>
                <th scope="col">Unit amount</th>
                <th scope="col">Total (INR)</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((l) => (
                <tr key={l.id}>
                  <td data-label="Description">{l.description}</td>
                  <td data-label="Quantity">{l.quantity}</td>
                  <td data-label="Unit amount">
                    {formatPaise(l.unitAmountPaise)}
                  </td>
                  <td data-label="Total">{formatPaise(l.totalPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <dl>
          <div>
            <dt>Invoice total</dt>
            <dd>{formatPaise(invoice.totalPaise)}</dd>
          </div>
          <div>
            <dt>Payments applied</dt>
            <dd>{formatPaise(invoice.balance!.paidPaise)}</dd>
          </div>
          <div>
            <dt>Credits / adjustments</dt>
            <dd>{formatPaise(invoice.balance!.creditPaise)}</dd>
          </div>
          <div>
            <dt>Outstanding</dt>
            <dd>{formatPaise(invoice.balance!.outstandingPaise)}</dd>
          </div>
        </dl>
        {invoice.notes && <p>{invoice.notes}</p>}
        {invoice.voidReason && <p>Void reason: {invoice.voidReason}</p>}
        <section>
          <h2>Payment history</h2>
          {invoice.allocations.length ? (
            invoice.allocations.map((a) => (
              <div className="agenda-row" key={a.id}>
                <Link href={`/admin/payments/receipts/${a.payment.id}`}>
                  {a.payment.receiptNumber}
                </Link>
                <span>
                  {accountName(a.payment.payer)}
                  <small>
                    <Day value={a.payment.paymentDate} />
                  </small>
                </span>
                <strong>{formatPaise(a.amountPaise)}</strong>
                <Status
                  value={
                    a.reversedAt || a.payment.state === "REVERSED"
                      ? "REVERSED"
                      : "CONFIRMED"
                  }
                />
              </div>
            ))
          ) : (
            <p>No payment allocations have been recorded for this invoice.</p>
          )}
        </section>
        <section>
          <h2>Adjustments</h2>
          {invoice.adjustments.length ? (
            invoice.adjustments.map((a) => (
              <div className="agenda-row" key={a.id}>
                <span>
                  {label(a.category)}
                  <small>{a.reason}</small>
                </span>
                <strong>{formatPaise(a.amountPaise)}</strong>
              </div>
            ))
          ) : (
            <p>No credits or withholding adjustments.</p>
          )}
        </section>
      </article>
      {invoice.state === "DRAFT" && (
        <section className="admin-panel">
          <h2>Issue this invoice</h2>
          <p className="admin-help">
            Review the account, dates and amount above. Issuing finalizes this
            invoice.
          </p>
          <FinanceForm
            fixed={{ action: "invoice.issue", id }}
            submit="Issue invoice"
          />
        </section>
      )}
      {invoice.state === "ISSUED" && invoice.balance!.outstandingPaise > 0n && (
        <details className="finance-disclosure">
          <summary>Apply a documented credit</summary>
          <FinanceForm
            fixed={{ action: "invoice.adjust", id }}
            fields={[
              moneyField,
              {
                name: "category",
                label: "Adjustment category",
                type: "select",
                required: true,
                options: [
                  "DISCOUNT",
                  "CREDIT",
                  "WRITE_OFF",
                  "CORRECTION",
                  "WITHHOLDING",
                ].map((v) => ({ value: v, label: label(v) })),
              },
              reasonField,
              referenceField,
            ]}
            submit="Apply credit"
          />
        </details>
      )}
      {invoice.state !== "VOID" &&
        !invoice.allocations.length &&
        !invoice.adjustments.length && (
          <details className="finance-disclosure">
            <summary>Void this invoice</summary>
            <FinanceForm
              fixed={{ action: "invoice.void", id }}
              fields={[reasonField]}
              submit="Void invoice"
            />
          </details>
        )}
    </>
  );
}
