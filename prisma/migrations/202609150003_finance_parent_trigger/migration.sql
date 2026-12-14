BEGIN;
-- Branch by row type before referencing table-specific columns. PostgreSQL prepares
-- an entire expression even when the table-name portion of an AND is false.
CREATE OR REPLACE FUNCTION finance_protect_parent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'BillingAccount' THEN
    IF NEW."tenantId" IS DISTINCT FROM OLD."tenantId" OR NEW."corporateAccountId" IS DISTINCT FROM OLD."corporateAccountId" OR NEW.currency <> OLD.currency THEN
      RAISE EXCEPTION 'Billing account ownership is immutable' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'Tenancy' THEN
    IF (NEW."propertyId" <> OLD."propertyId" OR NEW."tenantId" <> OLD."tenantId") AND (EXISTS (SELECT 1 FROM "Invoice" WHERE "tenancyId" = OLD.id) OR EXISTS (SELECT 1 FROM "TenancyRentTerm" WHERE "tenancyId" = OLD.id)) THEN
      RAISE EXCEPTION 'Cannot move a financially established tenancy' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'StaffPayee' THEN
    IF NEW."propertyId" <> OLD."propertyId" AND EXISTS (SELECT 1 FROM "SalaryObligation" WHERE "staffId" = OLD.id) THEN
      RAISE EXCEPTION 'Cannot move a payroll payee' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END; $$;
COMMIT;
