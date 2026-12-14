import Link from "next/link";
import { notFound } from "next/navigation";
import { getTenantInvoice } from "@/server/repositories/tenant";
import { AccessError } from "@/server/security/errors";
import { formatPaise } from "@/shared/money";
import { label } from "@/domain/admin/domain";
import {
  Detail,
  DetailGrid,
  TenantDay,
  TenantPageHeader,
  TenantStatus,
} from "@/frontend/components/tenant/ui";
import { TenantPrintButton } from "@/frontend/components/tenant/forms";
import { CheckoutButton } from "@/frontend/components/tenant/checkout-button";
import { rentCheckoutAvailable } from "@/server/services/finance/rent-checkout";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ checkout?: string }>;
}) {
  const { id } = await params;
  const invoice = await getTenantInvoice(id).catch((error) => {
    if (error instanceof AccessError && error.status === 404) notFound();
    throw error;
  });
  const { checkout } = await searchParams;
  const payable =
    invoice.type === "RENT" &&
    invoice.state === "ISSUED" &&
    (invoice.balance?.outstandingPaise ?? 0n) > 0n;
  const canPay =
    payable &&
    rentCheckoutAvailable(
      invoice.property.id,
      invoice.property.ownershipType,
      invoice.property.isDevelopmentFixture,
    );
  return (
    <>
      <TenantPageHeader
        title={invoice.invoiceNumber}
        description={`${label(invoice.type)} invoice · ${invoice.property.name}`}
      />
      <div className="tenant-actions">
        <Link className="tenant-button" href="/tenant/payments">
          Back to rent &amp; payments
        </Link>
        <TenantPrintButton />
        {canPay && checkout !== "return" && (
          <CheckoutButton invoiceId={invoice.id} />
        )}
      </div>
      {checkout === "return" && payable && (
        <p className="form-guidance">
          Waiting for payment confirmation. Refresh this invoice in a moment or
          check your payment history.
        </p>
      )}
      {payable && !canPay && (
        <p className="form-guidance">
          Online checkout is not available for this property. Contact the
          property team for payment options.
        </p>
      )}
      <article className="tenant-card tenant-document tenant-section-gap">
        {invoice.property.isDevelopmentFixture && (
          <p className="tenant-document-note">
            Fictional development invoice · no real business or tax details.
          </p>
        )}
        <div className="tenant-card-header">
          <h2>Invoice</h2>
          <TenantStatus value={invoice.balance?.status ?? invoice.state} />
        </div>
        <DetailGrid>
          <Detail label="Billing period">
            <TenantDay value={invoice.periodStart} /> –{" "}
            <TenantDay value={invoice.periodEnd} />
          </Detail>
          <Detail label="Issued / due">
            <TenantDay value={invoice.issueDate} /> /{" "}
            <TenantDay value={invoice.dueDate} />
          </Detail>
        </DetailGrid>
        <section>
          <h2>Charges</h2>
          <table className="tenant-table">
            <thead>
              <tr>
                <th>Description</th>
                <th>Quantity</th>
                <th>Unit amount</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((line) => (
                <tr key={line.id}>
                  <td data-label="Description">{line.description}</td>
                  <td data-label="Quantity">{line.quantity}</td>
                  <td data-label="Unit amount">
                    {formatPaise(line.unitAmountPaise)}
                  </td>
                  <td data-label="Total">{formatPaise(line.totalPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section>
          <DetailGrid>
            <Detail label="Invoice total">
              {formatPaise(invoice.totalPaise)}
            </Detail>
            <Detail label="Payments applied">
              {formatPaise(invoice.balance?.paidPaise ?? 0n)}
            </Detail>
            <Detail label="Credits / corrections">
              {formatPaise(invoice.balance?.creditPaise ?? 0n)}
            </Detail>
            <Detail label="Outstanding">
              {formatPaise(
                invoice.balance?.outstandingPaise ?? invoice.totalPaise,
              )}
            </Detail>
          </DetailGrid>
        </section>
        <section>
          <h2>Payment history</h2>
          {invoice.allocations.length ? (
            <ul className="tenant-list">
              {invoice.allocations.map((allocation) => (
                <li key={allocation.id}>
                  <span>
                    <Link href={`/tenant/receipts/${allocation.payment.id}`}>
                      <strong>{allocation.payment.receiptNumber}</strong>
                    </Link>
                    <small>
                      <TenantDay value={allocation.payment.paymentDate} />
                    </small>
                  </span>
                  <span className="tenant-row-side">
                    <strong>{formatPaise(allocation.amountPaise)}</strong>
                    <TenantStatus
                      value={
                        allocation.reversedAt ||
                        allocation.payment.state === "REVERSED"
                          ? "REVERSED"
                          : "CONFIRMED"
                      }
                    />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p>No recorded payment has been allocated to this invoice.</p>
          )}
        </section>
      </article>
    </>
  );
}
