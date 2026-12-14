CREATE TYPE "PropertyEnquirySource" AS ENUM ('WEBSITE');
CREATE TYPE "PropertyEnquiryStatus" AS ENUM ('NEW', 'CONTACTED', 'CLOSED');

ALTER TABLE "PropertyEnquiry"
  ADD COLUMN "source" "PropertyEnquirySource" NOT NULL DEFAULT 'WEBSITE',
  ADD COLUMN "status" "PropertyEnquiryStatus" NOT NULL DEFAULT 'NEW',
  ADD COLUMN "campaignSource" VARCHAR(80),
  ADD COLUMN "campaignMedium" VARCHAR(80),
  ADD COLUMN "campaignName" VARCHAR(80),
  ADD COLUMN "availabilityEmailOptInAt" TIMESTAMPTZ(3);

CREATE INDEX "PropertyEnquiry_propertyId_email_idx" ON "PropertyEnquiry"("propertyId", "email");
