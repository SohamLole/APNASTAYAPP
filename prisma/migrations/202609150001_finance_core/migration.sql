BEGIN;
-- CreateEnum
CREATE TYPE "ProrationMode" AS ENUM ('FULL_MONTH', 'DAILY_PRORATION');

-- CreateEnum
CREATE TYPE "InvoiceType" AS ENUM ('RENT', 'SECURITY_DEPOSIT', 'LATE_FEE', 'ADDITIONAL_CHARGE', 'OTHER');

-- CreateEnum
CREATE TYPE "InvoiceState" AS ENUM ('DRAFT', 'ISSUED', 'VOID');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'UPI_MANUAL', 'CHEQUE', 'OTHER');

-- CreateEnum
CREATE TYPE "PaymentState" AS ENUM ('CONFIRMED', 'REVERSED');

-- CreateEnum
CREATE TYPE "AdjustmentCategory" AS ENUM ('DISCOUNT', 'CREDIT', 'WRITE_OFF', 'CORRECTION', 'WITHHOLDING');

-- CreateEnum
CREATE TYPE "DepositMovementKind" AS ENUM ('REFUND', 'DEDUCTION');

-- CreateTable
CREATE TABLE "PropertyFinanceSettings" (
    "propertyId" TEXT NOT NULL,
    "timeZone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "proration" "ProrationMode" NOT NULL,
    "dueDay" INTEGER NOT NULL DEFAULT 5,
    "withholdingEnabled" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "PropertyFinanceSettings_pkey" PRIMARY KEY ("propertyId")
);

-- CreateTable
CREATE TABLE "TenancyRentTerm" (
    "id" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "monthlyRentPaise" BIGINT NOT NULL,
    "currency" "Currency" NOT NULL DEFAULT 'INR',
    "effectiveFrom" DATE NOT NULL,
    "effectiveUntil" DATE,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenancyRentTerm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceSequence" (
    "propertyId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "nextValue" INTEGER NOT NULL,

    CONSTRAINT "FinanceSequence_pkey" PRIMARY KEY ("propertyId","year","kind")
);

-- CreateTable
CREATE TABLE "FinanceCommand" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceCommand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "billingAccountId" TEXT NOT NULL,
    "tenancyId" TEXT,
    "invoiceNumber" TEXT NOT NULL,
    "type" "InvoiceType" NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "issueDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "currency" "Currency" NOT NULL DEFAULT 'INR',
    "totalPaise" BIGINT NOT NULL,
    "state" "InvoiceState" NOT NULL DEFAULT 'DRAFT',
    "generationKey" TEXT,
    "notes" VARCHAR(1000),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finalizedAt" TIMESTAMPTZ(3),
    "voidedAt" TIMESTAMPTZ(3),
    "voidReason" VARCHAR(500),

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceLineItem" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "category" "InvoiceType" NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unitAmountPaise" BIGINT NOT NULL,
    "totalPaise" BIGINT NOT NULL,

    CONSTRAINT "InvoiceLineItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "payerBillingAccountId" TEXT NOT NULL,
    "receiptNumber" TEXT NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "currency" "Currency" NOT NULL DEFAULT 'INR',
    "method" "PaymentMethod" NOT NULL,
    "reference" VARCHAR(160),
    "paymentDate" DATE NOT NULL,
    "state" "PaymentState" NOT NULL DEFAULT 'CONFIRMED',
    "source" TEXT NOT NULL DEFAULT 'ADMIN_RECORDED',
    "notes" VARCHAR(1000),
    "receivedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reversedAt" TIMESTAMPTZ(3),
    "reversalReason" VARCHAR(500),

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAllocation" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reversedAt" TIMESTAMPTZ(3),
    "reversalReason" VARCHAR(500),

    CONSTRAINT "PaymentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceAdjustment" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "category" "AdjustmentCategory" NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "reference" VARCHAR(160),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoiceAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DepositMovement" (
    "id" TEXT NOT NULL,
    "allocationId" TEXT NOT NULL,
    "kind" "DepositMovementKind" NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "recipientBillingAccountId" TEXT,
    "date" DATE NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "reference" VARCHAR(160),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DepositMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseCategory" (
    "code" VARCHAR(40) NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "ExpenseCategory_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "categoryCode" TEXT NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "currency" "Currency" NOT NULL DEFAULT 'INR',
    "date" DATE NOT NULL,
    "payee" VARCHAR(160) NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reference" VARCHAR(160),
    "notes" VARCHAR(1000),
    "billId" TEXT,
    "salaryId" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reversedAt" TIMESTAMPTZ(3),
    "reversalReason" VARCHAR(500),

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bill" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "categoryCode" TEXT NOT NULL,
    "vendor" VARCHAR(160) NOT NULL,
    "reference" VARCHAR(160),
    "description" VARCHAR(500) NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "issueDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "currency" "Currency" NOT NULL DEFAULT 'INR',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMPTZ(3),
    "voidReason" VARCHAR(500),

    CONSTRAINT "Bill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffPayee" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "roleLabel" VARCHAR(80) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "StaffPayee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalaryObligation" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "grossPaise" BIGINT NOT NULL,
    "deductionsPaise" BIGINT NOT NULL DEFAULT 0,
    "netPaise" BIGINT NOT NULL,
    "currency" "Currency" NOT NULL DEFAULT 'INR',
    "reason" VARCHAR(500),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMPTZ(3),
    "voidReason" VARCHAR(500),

    CONSTRAINT "SalaryObligation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TenancyRentTerm_tenancyId_effectiveFrom_key" ON "TenancyRentTerm"("tenancyId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceCommand_propertyId_key_key" ON "FinanceCommand"("propertyId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_invoiceNumber_key" ON "Invoice"("invoiceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_generationKey_key" ON "Invoice"("generationKey");

-- CreateIndex
CREATE INDEX "Invoice_propertyId_issueDate_idx" ON "Invoice"("propertyId", "issueDate");

-- CreateIndex
CREATE INDEX "Invoice_propertyId_type_periodStart_idx" ON "Invoice"("propertyId", "type", "periodStart");

-- CreateIndex
CREATE INDEX "Invoice_propertyId_state_dueDate_idx" ON "Invoice"("propertyId", "state", "dueDate");

-- CreateIndex
CREATE INDEX "Invoice_billingAccountId_idx" ON "Invoice"("billingAccountId");

-- CreateIndex
CREATE INDEX "Invoice_tenancyId_idx" ON "Invoice"("tenancyId");

-- CreateIndex
CREATE INDEX "InvoiceLineItem_invoiceId_idx" ON "InvoiceLineItem"("invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_receiptNumber_key" ON "Payment"("receiptNumber");

-- CreateIndex
CREATE INDEX "Payment_propertyId_paymentDate_idx" ON "Payment"("propertyId", "paymentDate");

-- CreateIndex
CREATE INDEX "Payment_payerBillingAccountId_idx" ON "Payment"("payerBillingAccountId");

-- CreateIndex
CREATE INDEX "PaymentAllocation_paymentId_idx" ON "PaymentAllocation"("paymentId");

-- CreateIndex
CREATE INDEX "PaymentAllocation_invoiceId_idx" ON "PaymentAllocation"("invoiceId");

-- CreateIndex
CREATE INDEX "InvoiceAdjustment_invoiceId_idx" ON "InvoiceAdjustment"("invoiceId");

-- CreateIndex
CREATE INDEX "DepositMovement_allocationId_idx" ON "DepositMovement"("allocationId");

-- CreateIndex
CREATE INDEX "Expense_propertyId_date_categoryCode_idx" ON "Expense"("propertyId", "date", "categoryCode");

-- CreateIndex
CREATE INDEX "Expense_billId_idx" ON "Expense"("billId");

-- CreateIndex
CREATE INDEX "Expense_salaryId_idx" ON "Expense"("salaryId");

-- CreateIndex
CREATE INDEX "Bill_propertyId_dueDate_idx" ON "Bill"("propertyId", "dueDate");

-- CreateIndex
CREATE INDEX "StaffPayee_propertyId_active_idx" ON "StaffPayee"("propertyId", "active");

-- CreateIndex
CREATE INDEX "SalaryObligation_propertyId_dueDate_idx" ON "SalaryObligation"("propertyId", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryObligation_staffId_periodStart_key" ON "SalaryObligation"("staffId", "periodStart");

-- AddForeignKey
ALTER TABLE "PropertyFinanceSettings" ADD CONSTRAINT "PropertyFinanceSettings_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenancyRentTerm" ADD CONSTRAINT "TenancyRentTerm_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceSequence" ADD CONSTRAINT "FinanceSequence_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceCommand" ADD CONSTRAINT "FinanceCommand_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceCommand" ADD CONSTRAINT "FinanceCommand_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_billingAccountId_fkey" FOREIGN KEY ("billingAccountId") REFERENCES "BillingAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceLineItem" ADD CONSTRAINT "InvoiceLineItem_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_payerBillingAccountId_fkey" FOREIGN KEY ("payerBillingAccountId") REFERENCES "BillingAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceAdjustment" ADD CONSTRAINT "InvoiceAdjustment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepositMovement" ADD CONSTRAINT "DepositMovement_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "PaymentAllocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepositMovement" ADD CONSTRAINT "DepositMovement_recipientBillingAccountId_fkey" FOREIGN KEY ("recipientBillingAccountId") REFERENCES "BillingAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_categoryCode_fkey" FOREIGN KEY ("categoryCode") REFERENCES "ExpenseCategory"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_salaryId_fkey" FOREIGN KEY ("salaryId") REFERENCES "SalaryObligation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bill" ADD CONSTRAINT "Bill_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bill" ADD CONSTRAINT "Bill_categoryCode_fkey" FOREIGN KEY ("categoryCode") REFERENCES "ExpenseCategory"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffPayee" ADD CONSTRAINT "StaffPayee_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryObligation" ADD CONSTRAINT "SalaryObligation_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryObligation" ADD CONSTRAINT "SalaryObligation_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffPayee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Application commands and direct SQL writes share the same property lock.
CREATE FUNCTION finance_property_lock() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p text;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Financial history cannot be deleted' USING ERRCODE = '23514'; END IF;
  IF TG_TABLE_NAME IN ('Invoice', 'Payment', 'Expense', 'Bill', 'SalaryObligation', 'FinanceCommand', 'StaffPayee', 'PropertyFinanceSettings') THEN p := NEW."propertyId";
  ELSIF TG_TABLE_NAME IN ('InvoiceLineItem', 'InvoiceAdjustment', 'PaymentAllocation') THEN SELECT "propertyId" INTO p FROM "Invoice" WHERE id = NEW."invoiceId";
  ELSIF TG_TABLE_NAME = 'DepositMovement' THEN SELECT i."propertyId" INTO p FROM "PaymentAllocation" a JOIN "Invoice" i ON i.id = a."invoiceId" WHERE a.id = NEW."allocationId";
  ELSE SELECT "propertyId" INTO p FROM "Tenancy" WHERE id = NEW."tenancyId";
  END IF;
  PERFORM id FROM "Property" WHERE id = p FOR UPDATE;
  RETURN NEW;
END; $$;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['Invoice','InvoiceLineItem','Payment','PaymentAllocation','InvoiceAdjustment','DepositMovement','Expense','Bill','SalaryObligation','FinanceCommand','StaffPayee','PropertyFinanceSettings','TenancyRentTerm','TenancyBillingResponsibility'] LOOP
    EXECUTE format('CREATE TRIGGER finance_00_lock BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION finance_property_lock()', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['Invoice','Payment','PaymentAllocation','InvoiceAdjustment','DepositMovement','Expense','Bill','SalaryObligation'] LOOP
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES "User"(id) ON DELETE RESTRICT', t, 'finance_actor_' || t, CASE WHEN t = 'Payment' THEN 'receivedBy' ELSE 'createdBy' END);
  END LOOP;
END; $$;

ALTER TABLE "PropertyFinanceSettings" ADD CONSTRAINT finance_due_day CHECK ("dueDay" BETWEEN 1 AND 28);
ALTER TABLE "TenancyRentTerm" ADD CONSTRAINT rent_term_values CHECK ("monthlyRentPaise" BETWEEN 1 AND 99999999999 AND ("effectiveUntil" IS NULL OR "effectiveUntil" > "effectiveFrom"));
ALTER TABLE "Invoice" ADD CONSTRAINT invoice_values CHECK ("totalPaise" BETWEEN 1 AND 99999999999 AND "periodEnd" > "periodStart" AND "dueDate" >= "issueDate" AND (state <> 'ISSUED' OR "finalizedAt" IS NOT NULL) AND (state = 'VOID') = ("voidedAt" IS NOT NULL) AND (state <> 'VOID' OR length(btrim("voidReason")) > 0));
ALTER TABLE "InvoiceLineItem" ADD CONSTRAINT invoice_line_values CHECK (quantity BETWEEN 1 AND 10000 AND "unitAmountPaise" > 0 AND "totalPaise" = quantity::bigint * "unitAmountPaise");
ALTER TABLE "Payment" ADD CONSTRAINT payment_values CHECK ("amountPaise" BETWEEN 1 AND 99999999999 AND source = 'ADMIN_RECORDED' AND (state = 'REVERSED') = ("reversedAt" IS NOT NULL) AND (state <> 'REVERSED' OR length(btrim("reversalReason")) > 0));
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT allocation_values CHECK ("amountPaise" > 0 AND ("reversedAt" IS NULL OR length(btrim("reversalReason")) > 0));
ALTER TABLE "InvoiceAdjustment" ADD CONSTRAINT adjustment_values CHECK ("amountPaise" > 0 AND length(btrim(reason)) > 0);
ALTER TABLE "DepositMovement" ADD CONSTRAINT deposit_values CHECK ("amountPaise" > 0 AND length(btrim(reason)) > 0 AND (kind = 'REFUND') = ("recipientBillingAccountId" IS NOT NULL));
ALTER TABLE "Expense" ADD CONSTRAINT expense_values CHECK ("amountPaise" BETWEEN 1 AND 99999999999 AND num_nonnulls("billId", "salaryId") <= 1 AND ("reversedAt" IS NULL OR length(btrim("reversalReason")) > 0));
ALTER TABLE "Bill" ADD CONSTRAINT bill_values CHECK ("amountPaise" BETWEEN 1 AND 99999999999 AND "periodEnd" > "periodStart" AND "dueDate" >= "issueDate" AND ("voidedAt" IS NULL OR length(btrim("voidReason")) > 0));
ALTER TABLE "SalaryObligation" ADD CONSTRAINT salary_values CHECK ("grossPaise" BETWEEN 1 AND 99999999999 AND "deductionsPaise" >= 0 AND "netPaise" = "grossPaise" - "deductionsPaise" AND "netPaise" > 0 AND "periodEnd" > "periodStart" AND EXTRACT(DAY FROM "periodStart") = 1 AND "periodEnd" = ("periodStart" + INTERVAL '1 month')::date AND ("voidedAt" IS NULL OR length(btrim("voidReason")) > 0));
CREATE UNIQUE INDEX expense_one_active_bill ON "Expense"("billId") WHERE "reversedAt" IS NULL AND "billId" IS NOT NULL;
CREATE UNIQUE INDEX expense_one_active_salary ON "Expense"("salaryId") WHERE "reversedAt" IS NULL AND "salaryId" IS NOT NULL;

CREATE FUNCTION finance_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE ignored text[];
BEGIN
  ignored := CASE TG_TABLE_NAME
    WHEN 'Invoice' THEN ARRAY['state','finalizedAt','voidedAt','voidReason']
    WHEN 'Payment' THEN ARRAY['state','reversedAt','reversalReason']
    WHEN 'PaymentAllocation' THEN ARRAY['reversedAt','reversalReason']
    WHEN 'Expense' THEN ARRAY['reversedAt','reversalReason']
    WHEN 'Bill' THEN ARRAY['voidedAt','voidReason']
    WHEN 'SalaryObligation' THEN ARRAY['voidedAt','voidReason']
    WHEN 'TenancyRentTerm' THEN ARRAY['effectiveUntil']
    WHEN 'TenancyBillingResponsibility' THEN ARRAY['validUntil']
    ELSE ARRAY[]::text[] END;
  IF (to_jsonb(NEW) - ignored) IS DISTINCT FROM (to_jsonb(OLD) - ignored) THEN
    RAISE EXCEPTION 'Financial records are immutable; reverse, credit or replace' USING ERRCODE = '23514';
  END IF;
  IF TG_TABLE_NAME = 'Invoice' THEN
    IF OLD.state = 'VOID' OR (OLD.state = 'ISSUED' AND NEW.state <> 'VOID') OR (OLD.state = 'DRAFT' AND NEW.state NOT IN ('ISSUED','VOID')) OR (OLD."finalizedAt" IS NOT NULL AND OLD."finalizedAt" IS DISTINCT FROM NEW."finalizedAt") THEN RAISE EXCEPTION 'Invalid invoice transition' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME = 'Payment' THEN
    IF OLD.state <> 'CONFIRMED' OR NEW.state <> 'REVERSED' THEN RAISE EXCEPTION 'Invalid payment transition' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME IN ('Expense', 'PaymentAllocation') THEN
    IF OLD."reversedAt" IS NOT NULL OR NEW."reversedAt" IS NULL THEN RAISE EXCEPTION 'Only reversal is permitted' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME IN ('Bill','SalaryObligation') THEN
    IF OLD."voidedAt" IS NOT NULL OR NEW."voidedAt" IS NULL THEN RAISE EXCEPTION 'Only void is permitted' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME = 'TenancyRentTerm' THEN
    IF OLD."effectiveUntil" IS NOT NULL OR NEW."effectiveUntil" IS NULL OR EXISTS (SELECT 1 FROM "Invoice" WHERE "tenancyId" = NEW."tenancyId" AND type = 'RENT' AND "periodEnd" > NEW."effectiveUntil") THEN RAISE EXCEPTION 'Cannot rewrite billed rent terms' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME = 'TenancyBillingResponsibility' THEN
    IF OLD."validUntil" IS NOT NULL OR NEW."validUntil" IS NULL OR EXISTS (SELECT 1 FROM "Invoice" WHERE "tenancyId" = NEW."tenancyId" AND type = 'RENT' AND "periodEnd" > NEW."validUntil") THEN RAISE EXCEPTION 'Cannot rewrite billed responsibility' USING ERRCODE = '23514'; END IF;
  ELSE RAISE EXCEPTION 'Append-only financial record' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END; $$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['Invoice','InvoiceLineItem','Payment','PaymentAllocation','InvoiceAdjustment','DepositMovement','Expense','Bill','SalaryObligation','FinanceCommand','TenancyRentTerm','TenancyBillingResponsibility'] LOOP
    EXECUTE format('CREATE TRIGGER finance_10_immutable BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION finance_immutable()', t);
  END LOOP;
END; $$;

CREATE FUNCTION finance_relationships() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p "Payment"; i "Invoice"; a "PaymentAllocation";
BEGIN
  IF TG_TABLE_NAME = 'PropertyFinanceSettings' THEN
    IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW."timeZone") THEN RAISE EXCEPTION 'Invalid business timezone' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME = 'Invoice' THEN
    IF NOT EXISTS (SELECT 1 FROM "BillingAccount" b WHERE b.id = NEW."billingAccountId" AND b.currency = NEW.currency AND (
      EXISTS (SELECT 1 FROM "TenancyBillingResponsibility" r JOIN "Tenancy" t ON t.id = r."tenancyId" WHERE r."billingAccountId" = b.id AND t."propertyId" = NEW."propertyId" AND (NEW."tenancyId" IS NULL OR t.id = NEW."tenancyId")) OR
      EXISTS (SELECT 1 FROM "Tenancy" t WHERE t."tenantId" = b."tenantId" AND t."propertyId" = NEW."propertyId" AND (NEW."tenancyId" IS NULL OR t.id = NEW."tenancyId")))) THEN RAISE EXCEPTION 'Invoice account or tenancy outside property' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME = 'Payment' THEN
    IF NOT EXISTS (SELECT 1 FROM "BillingAccount" b WHERE b.id = NEW."payerBillingAccountId" AND b.currency = NEW.currency AND (
      EXISTS (SELECT 1 FROM "TenancyBillingResponsibility" r JOIN "Tenancy" t ON t.id = r."tenancyId" WHERE r."billingAccountId" = b.id AND t."propertyId" = NEW."propertyId") OR
      EXISTS (SELECT 1 FROM "Tenancy" t WHERE t."tenantId" = b."tenantId" AND t."propertyId" = NEW."propertyId"))) THEN RAISE EXCEPTION 'Payer outside property' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME IN ('PaymentAllocation','InvoiceAdjustment','InvoiceLineItem') THEN
    SELECT * INTO i FROM "Invoice" WHERE id = NEW."invoiceId";
    IF TG_TABLE_NAME = 'InvoiceLineItem' THEN
      IF i.state <> 'DRAFT' OR i.type <> NEW.category THEN RAISE EXCEPTION 'Line requires matching draft invoice' USING ERRCODE = '23514'; END IF;
    ELSE
      IF i.state <> 'ISSUED' THEN RAISE EXCEPTION 'Only issued invoices accept settlement' USING ERRCODE = '23514'; END IF;
      IF TG_TABLE_NAME = 'PaymentAllocation' THEN
        SELECT * INTO p FROM "Payment" WHERE id = NEW."paymentId";
        -- Third-party payer is deliberate: account responsibility stays on the invoice.
        IF p."propertyId" <> i."propertyId" OR p.currency <> i.currency OR (TG_OP = 'INSERT' AND p.state <> 'CONFIRMED') THEN RAISE EXCEPTION 'Allocation payment mismatch' USING ERRCODE = '23514'; END IF;
      ELSIF NEW.category = 'WITHHOLDING' AND NOT EXISTS (SELECT 1 FROM "PropertyFinanceSettings" WHERE "propertyId" = i."propertyId" AND "withholdingEnabled") THEN RAISE EXCEPTION 'Withholding recognition is not enabled' USING ERRCODE = '23514';
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'DepositMovement' THEN
    SELECT * INTO a FROM "PaymentAllocation" WHERE id = NEW."allocationId";
    SELECT * INTO i FROM "Invoice" WHERE id = a."invoiceId";
    SELECT * INTO p FROM "Payment" WHERE id = a."paymentId";
    IF i.type <> 'SECURITY_DEPOSIT' OR i.state <> 'ISSUED' OR p.state <> 'CONFIRMED' OR a."reversedAt" IS NOT NULL OR NEW.date < p."paymentDate" OR (NEW.kind = 'REFUND' AND NEW."recipientBillingAccountId" <> p."payerBillingAccountId") THEN RAISE EXCEPTION 'Invalid deposit movement or refund recipient' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME = 'SalaryObligation' THEN
    IF NOT EXISTS (SELECT 1 FROM "StaffPayee" WHERE id = NEW."staffId" AND "propertyId" = NEW."propertyId") THEN RAISE EXCEPTION 'Staff outside property' USING ERRCODE = '23514'; END IF;
  ELSIF TG_TABLE_NAME = 'Expense' THEN
    IF NEW."billId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Bill" WHERE id = NEW."billId" AND "propertyId" = NEW."propertyId" AND "amountPaise" = NEW."amountPaise" AND "categoryCode" = NEW."categoryCode" AND "voidedAt" IS NULL) THEN RAISE EXCEPTION 'Bill outflow mismatch' USING ERRCODE = '23514'; END IF;
    IF NEW."salaryId" IS NOT NULL AND (NEW."categoryCode" <> 'SALARY' OR NOT EXISTS (SELECT 1 FROM "SalaryObligation" WHERE id = NEW."salaryId" AND "propertyId" = NEW."propertyId" AND "netPaise" = NEW."amountPaise" AND "voidedAt" IS NULL)) THEN RAISE EXCEPTION 'Salary outflow mismatch' USING ERRCODE = '23514'; END IF;
  END IF;
  RETURN NEW;
END; $$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['Invoice','InvoiceLineItem','Payment','PaymentAllocation','InvoiceAdjustment','DepositMovement','Expense','SalaryObligation','PropertyFinanceSettings'] LOOP
    EXECUTE format('CREATE TRIGGER finance_20_relationships BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION finance_relationships()', t);
  END LOOP;
END; $$;

-- Deferred checks see the entire posting, including lines created before invoice issue.
CREATE FUNCTION finance_validate_posting() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pid text; tid text;
BEGIN
  IF TG_TABLE_NAME IN ('Invoice','Payment','Expense','Bill','SalaryObligation') THEN pid := NEW."propertyId";
  ELSIF TG_TABLE_NAME IN ('InvoiceLineItem','InvoiceAdjustment','PaymentAllocation') THEN SELECT "propertyId" INTO pid FROM "Invoice" WHERE id = NEW."invoiceId";
  ELSIF TG_TABLE_NAME = 'DepositMovement' THEN SELECT i."propertyId" INTO pid FROM "Invoice" i JOIN "PaymentAllocation" a ON a."invoiceId" = i.id WHERE a.id = NEW."allocationId";
  ELSE tid := NEW."tenancyId"; SELECT "propertyId" INTO pid FROM "Tenancy" WHERE id = tid;
  END IF;
  IF EXISTS (SELECT 1 FROM "Invoice" i WHERE i."propertyId" = pid AND (
    (i.state = 'ISSUED' AND i."totalPaise" <> COALESCE((SELECT SUM(l."totalPaise") FROM "InvoiceLineItem" l WHERE l."invoiceId" = i.id),0)) OR
    COALESCE((SELECT SUM(a."amountPaise") FROM "PaymentAllocation" a JOIN "Payment" p ON p.id = a."paymentId" WHERE a."invoiceId" = i.id AND a."reversedAt" IS NULL AND p.state = 'CONFIRMED'),0) +
    COALESCE((SELECT SUM(c."amountPaise") FROM "InvoiceAdjustment" c WHERE c."invoiceId" = i.id),0) > i."totalPaise" OR
    (i.state = 'VOID' AND (EXISTS (SELECT 1 FROM "PaymentAllocation" a WHERE a."invoiceId" = i.id) OR EXISTS (SELECT 1 FROM "InvoiceAdjustment" c WHERE c."invoiceId" = i.id)))
  )) THEN RAISE EXCEPTION 'Invoice totals, settlement or void history conflict' USING ERRCODE = '23514'; END IF;
  IF EXISTS (SELECT 1 FROM "Payment" p WHERE p."propertyId" = pid AND COALESCE((SELECT SUM(a."amountPaise") FROM "PaymentAllocation" a WHERE a."paymentId" = p.id AND a."reversedAt" IS NULL),0) > p."amountPaise") THEN RAISE EXCEPTION 'Payment over-allocation' USING ERRCODE = '23514'; END IF;
  IF EXISTS (SELECT 1 FROM "PaymentAllocation" a JOIN "Payment" p ON p.id = a."paymentId" WHERE p."propertyId" = pid AND EXISTS (SELECT 1 FROM "DepositMovement" d WHERE d."allocationId" = a.id) AND (a."reversedAt" IS NOT NULL OR p.state = 'REVERSED' OR (SELECT SUM(d."amountPaise") FROM "DepositMovement" d WHERE d."allocationId" = a.id) > a."amountPaise")) THEN RAISE EXCEPTION 'Deposit liability conflict' USING ERRCODE = '23514'; END IF;
  IF EXISTS (SELECT 1 FROM "Expense" e LEFT JOIN "Bill" b ON b.id = e."billId" LEFT JOIN "SalaryObligation" s ON s.id = e."salaryId" WHERE e."propertyId" = pid AND e."reversedAt" IS NULL AND (b."voidedAt" IS NOT NULL OR s."voidedAt" IS NOT NULL)) THEN RAISE EXCEPTION 'Paid payable cannot be voided' USING ERRCODE = '23514'; END IF;
  IF tid IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM "TenancyRentTerm" a JOIN "TenancyRentTerm" b ON a."tenancyId" = b."tenancyId" AND a.id <> b.id WHERE a."tenancyId" = tid AND daterange(a."effectiveFrom",a."effectiveUntil",'[)') && daterange(b."effectiveFrom",b."effectiveUntil",'[)')) THEN RAISE EXCEPTION 'Overlapping rent terms' USING ERRCODE = '23514'; END IF;
    IF EXISTS (SELECT 1 FROM "TenancyRentTerm" t WHERE t."tenancyId" = tid AND t."monthlyRentPaise" <> COALESCE((SELECT SUM(r."monthlyAmountPaise") FROM "TenancyBillingResponsibility" r WHERE r."tenancyId" = tid AND r."validFrom" <= t."effectiveFrom" AND (r."validUntil" IS NULL OR r."validUntil" > t."effectiveFrom")),0)) THEN RAISE EXCEPTION 'Rent responsibilities must equal agreed rent' USING ERRCODE = '23514'; END IF;
    IF EXISTS (SELECT 1 FROM "TenancyBillingResponsibility" r JOIN "TenancyRentTerm" t ON t."tenancyId" = r."tenancyId" WHERE r."tenancyId" = tid AND ((r."validFrom" > t."effectiveFrom" AND (t."effectiveUntil" IS NULL OR r."validFrom" < t."effectiveUntil")) OR (r."validUntil" > t."effectiveFrom" AND (t."effectiveUntil" IS NULL OR r."validUntil" < t."effectiveUntil")))) THEN RAISE EXCEPTION 'Responsibility changes need a matching rent term boundary' USING ERRCODE = '23514'; END IF;
  END IF;
  RETURN NULL;
END; $$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['Invoice','InvoiceLineItem','Payment','PaymentAllocation','InvoiceAdjustment','DepositMovement','Expense','Bill','SalaryObligation','TenancyRentTerm','TenancyBillingResponsibility'] LOOP
    EXECUTE format('CREATE CONSTRAINT TRIGGER finance_valid_posting AFTER INSERT OR UPDATE ON %I DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_validate_posting()', t);
  END LOOP;
END; $$;

CREATE VIEW "InvoiceBalance" AS
SELECT i.id AS "invoiceId", i."propertyId", p.paid::bigint AS "paidPaise", c.credit::bigint AS "creditPaise",
  (CASE WHEN i.state = 'VOID' THEN 0 ELSE i."totalPaise" - p.paid - c.credit END)::bigint AS "outstandingPaise",
  CASE WHEN i.state <> 'ISSUED' THEN i.state::text WHEN i."totalPaise" = p.paid + c.credit THEN 'PAID'
    WHEN i."dueDate" < (CURRENT_TIMESTAMP AT TIME ZONE COALESCE(s."timeZone", 'Asia/Kolkata'))::date THEN 'OVERDUE'
    WHEN p.paid + c.credit > 0 THEN 'PARTIALLY_PAID' ELSE 'ISSUED' END AS status
FROM "Invoice" i LEFT JOIN "PropertyFinanceSettings" s ON s."propertyId" = i."propertyId"
CROSS JOIN LATERAL (SELECT COALESCE(SUM(a."amountPaise"),0) AS paid FROM "PaymentAllocation" a JOIN "Payment" p ON p.id = a."paymentId" WHERE a."invoiceId" = i.id AND a."reversedAt" IS NULL AND p.state = 'CONFIRMED') p
CROSS JOIN LATERAL (SELECT COALESCE(SUM(c."amountPaise"),0) AS credit FROM "InvoiceAdjustment" c WHERE c."invoiceId" = i.id) c;
CREATE VIEW "PaymentBalance" AS
SELECT p.id AS "paymentId", p."propertyId", a.allocated::bigint AS "allocatedPaise",
  (CASE WHEN p.state = 'CONFIRMED' THEN p."amountPaise" - a.allocated ELSE 0 END)::bigint AS "unallocatedPaise"
FROM "Payment" p CROSS JOIN LATERAL (SELECT COALESCE(SUM(a."amountPaise"),0) AS allocated FROM "PaymentAllocation" a WHERE a."paymentId" = p.id AND a."reversedAt" IS NULL AND p.state = 'CONFIRMED') a;

INSERT INTO "ExpenseCategory" (code,name) VALUES ('MAINTENANCE','Maintenance'),('SALARY','Salary'),('ELECTRICITY','Electricity'),('WATER','Water'),('INTERNET','Internet'),('HOUSEKEEPING','Housekeeping'),('SECURITY','Security'),('REPAIRS','Repairs'),('SUPPLIES','Supplies'),('OTHER','Other');

COMMIT;
