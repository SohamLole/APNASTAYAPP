ALTER TYPE "VerificationMethod" ADD VALUE 'DEVELOPMENT_MOCK';
ALTER TYPE "VerificationStatus" ADD VALUE 'MANUALLY_REVIEWED';
ALTER TYPE "VerificationAssurance" ADD VALUE 'DOCUMENT_SOURCE';
ALTER TYPE "VerificationAssurance" ADD VALUE 'DEVELOPMENT_MOCK';

ALTER TABLE "IdentityVerification"
  ADD COLUMN "verifiedDateOfBirth" DATE,
  ADD COLUMN "failureCode" VARCHAR(40),
  ADD COLUMN "sourceDocumentId" TEXT,
  ADD COLUMN "initiatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "expiresAt" TIMESTAMPTZ(3);

ALTER TABLE "IdentityVerification"
  ADD CONSTRAINT "IdentityVerification_sourceDocumentId_fkey"
  FOREIGN KEY ("sourceDocumentId") REFERENCES "Document"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "IdentityVerification_sourceDocumentId_key" ON "IdentityVerification"("sourceDocumentId");
CREATE INDEX "IdentityVerification_tenantId_method_createdAt_idx"
  ON "IdentityVerification"("tenantId", "method", "createdAt");

CREATE TABLE "IdentityVerificationAttempt" (
  id TEXT PRIMARY KEY,
  "verificationId" TEXT NOT NULL REFERENCES "IdentityVerification"(id) ON DELETE RESTRICT,
  "stateHash" VARCHAR(64) NOT NULL,
  "nonceHash" VARCHAR(64) NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "consumedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "IdentityVerificationAttempt_stateHash_key" ON "IdentityVerificationAttempt"("stateHash");
CREATE INDEX "IdentityVerificationAttempt_verificationId_createdAt_idx"
  ON "IdentityVerificationAttempt"("verificationId", "createdAt");
CREATE INDEX "IdentityVerificationAttempt_expiresAt_idx" ON "IdentityVerificationAttempt"("expiresAt");

ALTER TABLE "IdentityVerification" DROP CONSTRAINT "verified_requires_evidence";
ALTER TABLE "IdentityVerification" ADD CONSTRAINT "verified_requires_evidence"
  CHECK ("status" NOT IN ('VERIFIED','MANUALLY_REVIEWED') OR ("verifiedAt" IS NOT NULL AND "assurance" <> 'NONE'));
ALTER TABLE "IdentityVerification" ADD CONSTRAINT "manual_review_assurance_guard"
  CHECK ("status" <> 'MANUALLY_REVIEWED' OR ("method" = 'MANUAL_DOCUMENT' AND "assurance" = 'MANUAL_REVIEW'));
ALTER TABLE "IdentityVerification" ADD CONSTRAINT "development_mock_assurance_guard"
  CHECK (("method" = 'DEVELOPMENT_MOCK') = ("assurance" = 'DEVELOPMENT_MOCK'));
ALTER TABLE "IdentityVerification" ADD CONSTRAINT "identity_completed_assurance_guard"
  CHECK (
    "status" NOT IN ('VERIFIED','MANUALLY_REVIEWED') OR
    ("method" = 'MANUAL_DOCUMENT' AND "assurance" = 'MANUAL_REVIEW') OR
    ("method" = 'DEVELOPMENT_MOCK' AND "assurance" = 'DEVELOPMENT_MOCK') OR
    ("method" IN ('DIGILOCKER','UIDAI_OFFLINE_EKYC','PAN_AUTHORIZED_PROVIDER') AND "status" = 'VERIFIED' AND "assurance" = 'GOVERNMENT_BACKED')
  );
ALTER TABLE "IdentityVerification" ADD CONSTRAINT "identity_failure_code_safe"
  CHECK ("failureCode" IS NULL OR "failureCode" ~ '^[A-Z][A-Z0-9_]{1,39}$');
