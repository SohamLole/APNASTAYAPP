BEGIN;
-- Owning parties and scoped parents cannot be moved after financial history exists.
CREATE FUNCTION finance_protect_parent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'BillingAccount' AND (NEW."tenantId" IS DISTINCT FROM OLD."tenantId" OR NEW."corporateAccountId" IS DISTINCT FROM OLD."corporateAccountId" OR NEW.currency <> OLD.currency) THEN
    RAISE EXCEPTION 'Billing account ownership is immutable' USING ERRCODE = '23514';
  ELSIF TG_TABLE_NAME = 'Tenancy' AND (NEW."propertyId" <> OLD."propertyId" OR NEW."tenantId" <> OLD."tenantId") AND (EXISTS (SELECT 1 FROM "Invoice" WHERE "tenancyId" = OLD.id) OR EXISTS (SELECT 1 FROM "TenancyRentTerm" WHERE "tenancyId" = OLD.id)) THEN
    RAISE EXCEPTION 'Cannot move a financially established tenancy' USING ERRCODE = '23514';
  ELSIF TG_TABLE_NAME = 'StaffPayee' AND NEW."propertyId" <> OLD."propertyId" AND EXISTS (SELECT 1 FROM "SalaryObligation" WHERE "staffId" = OLD.id) THEN
    RAISE EXCEPTION 'Cannot move a payroll payee' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER finance_account_owner BEFORE UPDATE ON "BillingAccount" FOR EACH ROW EXECUTE FUNCTION finance_protect_parent();
CREATE TRIGGER finance_tenancy_owner BEFORE UPDATE ON "Tenancy" FOR EACH ROW EXECUTE FUNCTION finance_protect_parent();
CREATE TRIGGER finance_staff_owner BEFORE UPDATE ON "StaffPayee" FOR EACH ROW EXECUTE FUNCTION finance_protect_parent();

CREATE FUNCTION finance_responsibility_overlap() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "TenancyBillingResponsibility" a JOIN "TenancyBillingResponsibility" b ON a."tenancyId" = b."tenancyId" AND a."billingAccountId" = b."billingAccountId" AND a.id <> b.id WHERE a."tenancyId" = NEW."tenancyId" AND daterange(a."validFrom",a."validUntil",'[)') && daterange(b."validFrom",b."validUntil",'[)')) THEN
    RAISE EXCEPTION 'Overlapping billing responsibility' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER finance_responsibility_overlap AFTER INSERT OR UPDATE ON "TenancyBillingResponsibility" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_responsibility_overlap();
COMMIT;
