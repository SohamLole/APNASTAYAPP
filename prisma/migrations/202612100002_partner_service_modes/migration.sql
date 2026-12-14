CREATE TYPE "PartnerServiceMode" AS ENUM ('MANAGEMENT', 'LISTING_ONLY');

ALTER TABLE "Invitation" ADD COLUMN "partnerServiceMode" "PartnerServiceMode";
ALTER TABLE "PartnerOrganization" ADD COLUMN "serviceMode" "PartnerServiceMode" NOT NULL DEFAULT 'MANAGEMENT';

CREATE TABLE "PropertyEnquiry" (
  "id" TEXT PRIMARY KEY,
  "propertyId" TEXT NOT NULL REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "submissionKey" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "email" VARCHAR(254) NOT NULL,
  "message" VARCHAR(1000),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "PropertyEnquiry_propertyId_submissionKey_key" ON "PropertyEnquiry"("propertyId", "submissionKey");
CREATE INDEX "PropertyEnquiry_propertyId_createdAt_idx" ON "PropertyEnquiry"("propertyId", "createdAt");
