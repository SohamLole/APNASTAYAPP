-- Constraints Prisma cannot express. Keep these when generating future migrations.
ALTER TABLE "User" ADD CONSTRAINT "user_email_normalized" CHECK ("email" = lower("email") AND "email" = btrim("email"));
ALTER TABLE "Invitation" ADD CONSTRAINT "invitation_scope" CHECK (
  ("kind" = 'SUPER_ADMIN_BOOTSTRAP' AND "propertyId" IS NULL AND "issuerId" IS NULL) OR
  ("kind" IN ('TENANT', 'PROPERTY_ADMIN') AND "propertyId" IS NOT NULL AND "issuerId" IS NOT NULL)
);
ALTER TABLE "Invitation" ADD CONSTRAINT "invitation_hash" CHECK ("tokenHash" ~ '^[a-f0-9]{64}$');
ALTER TABLE "Invitation" ADD CONSTRAINT "invitation_expiry" CHECK ("expiresAt" > "createdAt");
ALTER TABLE "BillingAccount" ADD CONSTRAINT "billing_exactly_one_owner" CHECK (num_nonnulls("tenantId", "corporateAccountId") = 1);
ALTER TABLE "TenancyBillingResponsibility" ADD CONSTRAINT "billing_positive_amount" CHECK ("monthlyAmountPaise" > 0);
ALTER TABLE "TenancyBillingResponsibility" ADD CONSTRAINT "billing_date_order" CHECK ("validUntil" IS NULL OR "validUntil" > "validFrom");
ALTER TABLE "Tenancy" ADD CONSTRAINT "tenancy_date_order" CHECK ("endedAt" IS NULL OR ("startedAt" IS NOT NULL AND "endedAt" >= "startedAt"));
ALTER TABLE "CorporateAccount" ADD CONSTRAINT "corporate_payment_terms" CHECK ("paymentTermDays" IS NULL OR "paymentTermDays" >= 0);
ALTER TABLE "IdentityVerification" ADD CONSTRAINT "identity_last_four_only" CHECK ("identifierLast4" IS NULL OR "identifierLast4" ~ '^[0-9]{4}$');
ALTER TABLE "IdentityVerification" ADD CONSTRAINT "manual_is_not_government" CHECK (NOT ("method" = 'MANUAL_DOCUMENT' AND "assurance" = 'GOVERNMENT_BACKED'));
ALTER TABLE "IdentityVerification" ADD CONSTRAINT "verified_requires_evidence" CHECK ("status" <> 'VERIFIED' OR ("verifiedAt" IS NOT NULL AND "assurance" <> 'NONE'));
ALTER TABLE "Account" ADD CONSTRAINT "credential_identity" CHECK ("providerId" <> 'credential' OR ("accountId" = "userId" AND "password" IS NOT NULL));

CREATE FUNCTION enforce_assignment_role() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "User" WHERE id = NEW."userId" AND "internalRole" = 'PROPERTY_ADMIN') THEN
    RAISE EXCEPTION 'Assignment requires Property Admin identity' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER assignment_role BEFORE INSERT OR UPDATE ON "PropertyAdminAssignment" FOR EACH ROW EXECUTE FUNCTION enforce_assignment_role();

CREATE FUNCTION invalidate_user_security_state() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."email" IS DISTINCT FROM OLD."email" THEN
    NEW."emailVerified" := false;
    UPDATE "Invitation" SET "revokedAt" = now() WHERE "userId" = OLD.id AND "consumedAt" IS NULL;
  END IF;
  IF NEW."email" IS DISTINCT FROM OLD."email" OR NEW."internalRole" IS DISTINCT FROM OLD."internalRole"
     OR NEW."status" IS DISTINCT FROM OLD."status" OR NEW."emailVerified" IS DISTINCT FROM OLD."emailVerified" THEN
    DELETE FROM "Session" WHERE "userId" = OLD.id;
  END IF;
  IF NEW."internalRole" <> 'PROPERTY_ADMIN' AND EXISTS (SELECT 1 FROM "PropertyAdminAssignment" WHERE "userId" = OLD.id) THEN
    RAISE EXCEPTION 'Remove property assignment before changing identity' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER user_security_change BEFORE UPDATE ON "User" FOR EACH ROW EXECUTE FUNCTION invalidate_user_security_state();

CREATE FUNCTION invalidate_assignment_sessions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "Session" WHERE "userId" = OLD."userId";
  IF TG_OP = 'UPDATE' THEN
    DELETE FROM "Session" WHERE "userId" = NEW."userId";
    RETURN NEW;
  END IF;
  RETURN OLD;
END; $$;
CREATE TRIGGER assignment_session_change AFTER UPDATE OR DELETE ON "PropertyAdminAssignment" FOR EACH ROW EXECUTE FUNCTION invalidate_assignment_sessions();

CREATE FUNCTION protect_audit_events() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Audit events are append-only' USING ERRCODE = '23514';
END; $$;
CREATE TRIGGER immutable_audit_events BEFORE UPDATE OR DELETE ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION protect_audit_events();

CREATE FUNCTION enforce_billing_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "BillingAccount" b JOIN "Tenancy" t ON t.id = NEW."tenancyId"
    WHERE b.id = NEW."billingAccountId" AND b."tenantId" IS NOT NULL AND b."tenantId" <> t."tenantId"
  ) THEN
    RAISE EXCEPTION 'Tenant billing owner must match the occupant' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER billing_owner_scope BEFORE INSERT OR UPDATE ON "TenancyBillingResponsibility" FOR EACH ROW EXECUTE FUNCTION enforce_billing_owner();
