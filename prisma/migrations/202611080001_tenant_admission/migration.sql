CREATE TABLE "PropertyAdmissionSettings" (
  "propertyId" TEXT PRIMARY KEY REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "terms" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "ownerName" VARCHAR(160) NOT NULL,
  "phone" VARCHAR(30) NOT NULL,
  "email" VARCHAR(254),
  "ownerPhotoId" TEXT,
  "ownerSignatureId" TEXT,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE TABLE "TenantRegistration" (
  "id" TEXT PRIMARY KEY,
  "tenancyId" TEXT NOT NULL UNIQUE REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "details" JSONB NOT NULL,
  "aadhaarEncrypted" TEXT NOT NULL,
  "photoId" TEXT NOT NULL,
  "signatureId" TEXT NOT NULL,
  "aadhaarPhotoId" TEXT NOT NULL,
  "employmentPhotoId" TEXT NOT NULL,
  "acceptedTerms" TEXT NOT NULL,
  "acceptedRevision" INTEGER NOT NULL,
  "acceptedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
