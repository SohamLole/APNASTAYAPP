CREATE TYPE "ListingStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'PAUSED', 'ARCHIVED');

CREATE TABLE "PublicPropertyListing" (
  "id" TEXT NOT NULL,
  "slug" VARCHAR(80) NOT NULL,
  "listingStatus" "ListingStatus" NOT NULL DEFAULT 'DRAFT',
  "propertyId" TEXT,
  "partnerOrganizationId" TEXT,
  "partnerPropertyName" VARCHAR(160),
  "publicLocationLabel" VARCHAR(160),
  "shortDescription" VARCHAR(320),
  "coverImagePath" VARCHAR(200),
  "startingRentPaise" BIGINT,
  "currency" "Currency" NOT NULL DEFAULT 'INR',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "PublicPropertyListing_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "public_listing_source" CHECK (
    ("propertyId" IS NOT NULL AND "partnerOrganizationId" IS NULL AND "partnerPropertyName" IS NULL)
    OR
    ("propertyId" IS NULL AND "partnerOrganizationId" IS NOT NULL
      AND "partnerPropertyName" IS NOT NULL AND length(btrim("partnerPropertyName")) > 0)
  ),
  CONSTRAINT "public_listing_slug" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT "public_listing_rent" CHECK ("startingRentPaise" IS NULL OR "startingRentPaise" > 0),
  CONSTRAINT "public_listing_local_cover" CHECK (
    "coverImagePath" IS NULL OR "coverImagePath" ~ '^/properties/[a-z0-9][a-z0-9-]*\.(jpg|jpeg|png|webp|avif)$'
  ),
  CONSTRAINT "PublicPropertyListing_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PublicPropertyListing_partnerOrganizationId_fkey" FOREIGN KEY ("partnerOrganizationId") REFERENCES "PartnerOrganization"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "PublicPropertyListing_slug_key" ON "PublicPropertyListing"("slug");
CREATE UNIQUE INDEX "PublicPropertyListing_propertyId_key" ON "PublicPropertyListing"("propertyId");
CREATE INDEX "PublicPropertyListing_listingStatus_createdAt_slug_idx" ON "PublicPropertyListing"("listingStatus", "createdAt", "slug");
CREATE INDEX "PublicPropertyListing_partnerOrganizationId_idx" ON "PublicPropertyListing"("partnerOrganizationId");
