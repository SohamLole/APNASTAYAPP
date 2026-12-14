CREATE TABLE "RentCheckout" (
  "id" TEXT PRIMARY KEY,
  "invoiceId" TEXT NOT NULL REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "amountPaise" BIGINT NOT NULL CHECK ("amountPaise" BETWEEN 1 AND 99999999999),
  "providerLinkId" TEXT UNIQUE,
  "checkoutUrl" TEXT,
  "providerPaymentId" TEXT UNIQUE,
  "ledgerPaymentId" TEXT UNIQUE REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "confirmedAt" TIMESTAMPTZ(3),
  CHECK (("providerPaymentId" IS NULL) = ("confirmedAt" IS NULL)
    AND ("ledgerPaymentId" IS NULL) = ("confirmedAt" IS NULL))
);
CREATE INDEX "RentCheckout_invoiceId_expiresAt_idx" ON "RentCheckout" ("invoiceId", "expiresAt");

ALTER TABLE "Payment" DROP CONSTRAINT payment_values;
ALTER TABLE "Payment" ADD CONSTRAINT payment_values CHECK (
  "amountPaise" BETWEEN 1 AND 99999999999
  AND (source = 'ADMIN_RECORDED' OR (source = 'RAZORPAY' AND reference IS NOT NULL AND reference ~ '^pay_[A-Za-z0-9]+$'))
  AND (state = 'REVERSED') = ("reversedAt" IS NOT NULL)
  AND (state <> 'REVERSED' OR length(btrim("reversalReason")) > 0)
);
CREATE UNIQUE INDEX payment_razorpay_reference ON "Payment" (reference) WHERE source = 'RAZORPAY';
