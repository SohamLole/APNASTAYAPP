-- Tenant profile data is intentionally limited to operational onboarding fields.
ALTER TABLE "TenantProfile"
  ADD COLUMN "dateOfBirth" DATE,
  ADD COLUMN gender VARCHAR(40),
  ADD COLUMN "permanentAddress" VARCHAR(1000),
  ADD COLUMN "previousAddress" VARCHAR(1000),
  ADD COLUMN "companyName" VARCHAR(160),
  ADD COLUMN "employeeId" VARCHAR(80),
  ADD COLUMN designation VARCHAR(120),
  ADD COLUMN "officeAddress" VARCHAR(1000),
  ADD COLUMN "officeContact" VARCHAR(120),
  ADD COLUMN "joiningDate" DATE,
  ADD COLUMN "emergencyName" VARCHAR(160),
  ADD COLUMN "emergencyRelationship" VARCHAR(80),
  ADD COLUMN "emergencyPhone" VARCHAR(30),
  ADD COLUMN "emergencyAddress" VARCHAR(1000);

CREATE TYPE "LeavingNoticeType" AS ENUM ('END_OF_STAY','EARLY_EXIT','OTHER');
CREATE TYPE "LeavingNoticeStatus" AS ENUM ('SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED','CHECKOUT_SCHEDULED','COMPLETED','CANCELLED');

CREATE TABLE "LeavingNotice" (
  id TEXT PRIMARY KEY,
  "tenancyId" TEXT NOT NULL REFERENCES "Tenancy"(id) ON DELETE RESTRICT,
  type "LeavingNoticeType" NOT NULL,
  "intendedLeavingDate" DATE NOT NULL,
  "expectedCheckoutDate" DATE NOT NULL,
  reason VARCHAR(500),
  notes VARCHAR(2000),
  status "LeavingNoticeStatus" NOT NULL DEFAULT 'SUBMITTED',
  version INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "LeavingNotice_tenancyId_createdAt_idx" ON "LeavingNotice"("tenancyId","createdAt");
CREATE INDEX "LeavingNotice_status_expectedCheckoutDate_idx" ON "LeavingNotice"(status,"expectedCheckoutDate");
CREATE UNIQUE INDEX "LeavingNotice_one_open_per_tenancy"
  ON "LeavingNotice"("tenancyId")
  WHERE status NOT IN ('REJECTED','COMPLETED','CANCELLED');

CREATE TABLE "LeavingNoticeEvent" (
  id TEXT PRIMARY KEY,
  "leavingNoticeId" TEXT NOT NULL REFERENCES "LeavingNotice"(id) ON DELETE RESTRICT,
  status "LeavingNoticeStatus" NOT NULL,
  note VARCHAR(500),
  "actorId" TEXT NOT NULL,
  "actorType" VARCHAR(20) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "LeavingNoticeEvent_leavingNoticeId_createdAt_idx" ON "LeavingNoticeEvent"("leavingNoticeId","createdAt");

CREATE FUNCTION enforce_leaving_notice_transition() RETURNS trigger AS $$
BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF (OLD.status='SUBMITTED' AND NEW.status IN ('UNDER_REVIEW','CANCELLED')) OR
     (OLD.status='UNDER_REVIEW' AND NEW.status IN ('APPROVED','REJECTED','CANCELLED')) OR
     (OLD.status='APPROVED' AND NEW.status IN ('CHECKOUT_SCHEDULED','CANCELLED')) OR
     (OLD.status='CHECKOUT_SCHEDULED' AND NEW.status IN ('COMPLETED','CANCELLED')) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'invalid leaving notice transition';
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER "LeavingNotice_transition_guard"
BEFORE UPDATE OF status ON "LeavingNotice"
FOR EACH ROW EXECUTE FUNCTION enforce_leaving_notice_transition();
