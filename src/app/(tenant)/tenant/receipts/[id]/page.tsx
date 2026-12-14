import Link from "next/link";
import { notFound } from "next/navigation";
import { getTenantReceipt } from "@/server/repositories/tenant";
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

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const receipt = await getTenantReceipt(id).catch((error) => {
    if (error instanceof AccessError && error.status === 404) notFound();
    throw error;
  });
  return (
    <>
      <TenantPageHeader
        title={receipt.receiptNumber}
        description={`Payment receipt · ${receipt.property.name}`}
      />
      <div className="tenant-actions">
        <Link className="tenant-button" href="/tenant/payment-history">
          Back to payments
        </Link>
        <TenantPrintButton />
      </div>
      <article className="tenant-card tenant-document tenant-section-gap">
        {receipt.property.isDevelopmentFixture && (
          <p className="tenant-document-note">
            Fictional development payment · no real money received.
          </p>
        )}
        <div className="tenant-card-header">
          <h2>Receipt</h2>
          <TenantStatus value={receipt.state} />
        </div>
        <p className="form-guidance">
          {receipt.online
            ? "Payment confirmed by Razorpay."
            : "Payment recorded by the property team."}
        </p>
        <DetailGrid>
          <Detail label="Payer">{receipt.payerLabel}</Detail>
          <Detail
            label={
              receipt.online
                ? "Amount received"
                : "Amount applied to your invoices"
            }
          >
            {formatPaise(receipt.authorizedAmountPaise)}
          </Detail>
          <Detail label="Payment date">
            <TenantDay value={receipt.paymentDate} />
          </Detail>
          <Detail label="Method / reference">
            {receipt.online ? "Razorpay" : label(receipt.method)}
            {receipt.reference ? ` · ${receipt.reference}` : ""}
          </Detail>
        </DetailGrid>
        <section>
          <h2>Invoice allocations</h2>
          <table className="tenant-table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Type</th>
                <th>Period</th>
                <th>Amount</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {receipt.allocations.map((allocation) => (
                <tr key={allocation.id}>
                  <td data-label="Invoice">
                    <Link href={`/tenant/invoices/${allocation.invoice.id}`}>
                      {allocation.invoice.invoiceNumber}
                    </Link>
                  </td>
                  <td data-label="Type">{label(allocation.invoice.type)}</td>
                  <td data-label="Period">
                    <TenantDay value={allocation.invoice.periodStart} />
                  </td>
                  <td data-label="Amount">
                    {formatPaise(allocation.amountPaise)}
                  </td>
                  <td data-label="Status">
                    <TenantStatus
                      value={
                        allocation.reversedAt || receipt.state === "REVERSED"
                          ? "REVERSED"
                          : "CONFIRMED"
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        {receipt.allocations.some(
          (allocation) => allocation.invoice.type === "SECURITY_DEPOSIT",
        ) && (
          <section>
            <h2>Security deposit</h2>
            <p>
              The payer shown above is retained for deposit responsibility.
              Final deductions or refunds are Admin-controlled and are not
              triggered by a leaving notice.
            </p>
          </section>
        )}
      </article>
    </>
  );
}
