BEGIN;
-- CreateEnum
CREATE TYPE "OwnershipType" AS ENUM ('APNASTAY', 'PARTNER');

-- CreateEnum
CREATE TYPE "PropertyStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "RoomStatus" AS ENUM ('ACTIVE', 'UNAVAILABLE', 'MAINTENANCE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "BedStatus" AS ENUM ('VACANT', 'OCCUPIED', 'RESERVED', 'UNAVAILABLE', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "MediaCategory" AS ENUM ('EXTERIOR', 'ROOM', 'COMMON_AREA', 'KITCHEN', 'BATHROOM', 'AMENITY', 'OTHER');

-- DropForeignKey
ALTER TABLE "PropertyAdminAssignment" DROP CONSTRAINT "PropertyAdminAssignment_propertyId_fkey";

-- DropForeignKey
ALTER TABLE "PublicPropertyListing" DROP CONSTRAINT "PublicPropertyListing_partnerOrganizationId_fkey";

-- DropIndex
DROP INDEX "PublicPropertyListing_partnerOrganizationId_idx";

-- AlterTable
ALTER TABLE "Property" ADD COLUMN     "addressLine1" TEXT,
ADD COLUMN     "addressLine2" TEXT,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "country" TEXT NOT NULL DEFAULT 'IN',
ADD COLUMN     "isDevelopmentFixture" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "latitude" DECIMAL(9,6),
ADD COLUMN     "locality" TEXT,
ADD COLUMN     "longitude" DECIMAL(9,6),
ADD COLUMN     "ownershipType" "OwnershipType" NOT NULL DEFAULT 'APNASTAY',
ADD COLUMN     "partnerOrganizationId" TEXT,
ADD COLUMN     "postalCode" TEXT,
ADD COLUMN     "showFullAddressPublicly" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "state" TEXT,
ADD COLUMN     "status" "PropertyStatus" NOT NULL DEFAULT 'ACTIVE';

-- AlterTable
ALTER TABLE "PropertyAdminAssignment" ADD COLUMN     "ownershipType" "OwnershipType" NOT NULL DEFAULT 'APNASTAY';

-- Preserve each former partner listing as a distinct physical property.
ALTER TABLE "PublicPropertyListing" DROP CONSTRAINT "public_listing_source";
INSERT INTO "Property" (id, name, code, "ownershipType", "partnerOrganizationId", "createdAt", "updatedAt")
SELECT 'migrated-partner-' || id, "partnerPropertyName", 'MIGRATED-PARTNER-' || id, 'PARTNER', "partnerOrganizationId", "createdAt", "updatedAt"
FROM "PublicPropertyListing" WHERE "propertyId" IS NULL;
UPDATE "PublicPropertyListing" SET "propertyId" = 'migrated-partner-' || id WHERE "propertyId" IS NULL;
ALTER TABLE "PublicPropertyListing" DROP COLUMN "partnerOrganizationId",
DROP COLUMN "partnerPropertyName",
ADD COLUMN     "description" VARCHAR(12000),
ALTER COLUMN "propertyId" SET NOT NULL;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "isDevelopmentFixture" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Building" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "PropertyStatus" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "Building_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Floor" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Floor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoomType" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "name" TEXT NOT NULL,
    "sharingCapacity" INTEGER NOT NULL,
    "description" TEXT,
    "monthlyRentPaise" BIGINT,
    "depositPaise" BIGINT,

    CONSTRAINT "RoomType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Room" (
    "id" TEXT NOT NULL,
    "floorId" TEXT NOT NULL,
    "roomTypeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL,
    "status" "RoomStatus" NOT NULL DEFAULT 'ACTIVE',
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "monthlyRentPaise" BIGINT,
    "depositPaise" BIGINT,

    CONSTRAINT "Room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bed" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "bedCode" TEXT NOT NULL,
    "status" "BedStatus" NOT NULL DEFAULT 'UNAVAILABLE',
    "rentOverridePaise" BIGINT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Bed_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Amenity" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "iconKey" TEXT,
    "description" TEXT,

    CONSTRAINT "Amenity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PropertyAmenity" (
    "propertyId" TEXT NOT NULL,
    "amenityId" TEXT NOT NULL,

    CONSTRAINT "PropertyAmenity_pkey" PRIMARY KEY ("propertyId","amenityId")
);

-- CreateTable
CREATE TABLE "PropertyRule" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isPublic" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "PropertyRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PropertyMedia" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL DEFAULT 'IMAGE',
    "category" "MediaCategory" NOT NULL DEFAULT 'OTHER',
    "storageKey" VARCHAR(200) NOT NULL,
    "altText" VARCHAR(320) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isCover" BOOLEAN NOT NULL DEFAULT false,
    "listingStatus" "ListingStatus" NOT NULL DEFAULT 'DRAFT',

    CONSTRAINT "PropertyMedia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Building_propertyId_code_key" ON "Building"("propertyId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Floor_buildingId_number_key" ON "Floor"("buildingId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "RoomType_propertyId_slug_key" ON "RoomType"("propertyId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "RoomType_id_sharingCapacity_key" ON "RoomType"("id", "sharingCapacity");

-- CreateIndex
CREATE INDEX "Room_roomTypeId_status_isPublic_idx" ON "Room"("roomTypeId", "status", "isPublic");

-- CreateIndex
CREATE UNIQUE INDEX "Room_floorId_name_key" ON "Room"("floorId", "name");

-- CreateIndex
CREATE INDEX "Bed_roomId_status_idx" ON "Bed"("roomId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Bed_roomId_bedCode_key" ON "Bed"("roomId", "bedCode");

-- CreateIndex
CREATE UNIQUE INDEX "Amenity_slug_key" ON "Amenity"("slug");

-- CreateIndex
CREATE INDEX "PropertyAmenity_amenityId_idx" ON "PropertyAmenity"("amenityId");

-- CreateIndex
CREATE INDEX "PropertyRule_propertyId_isPublic_sortOrder_idx" ON "PropertyRule"("propertyId", "isPublic", "sortOrder");

-- CreateIndex
CREATE INDEX "PropertyMedia_propertyId_listingStatus_sortOrder_idx" ON "PropertyMedia"("propertyId", "listingStatus", "sortOrder");

-- CreateIndex
CREATE INDEX "Property_partnerOrganizationId_status_idx" ON "Property"("partnerOrganizationId", "status");

-- CreateIndex
CREATE INDEX "Property_ownershipType_status_idx" ON "Property"("ownershipType", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Property_id_ownershipType_key" ON "Property"("id", "ownershipType");

-- AddForeignKey
ALTER TABLE "Property" ADD CONSTRAINT "Property_partnerOrganizationId_fkey" FOREIGN KEY ("partnerOrganizationId") REFERENCES "PartnerOrganization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PropertyAdminAssignment" ADD CONSTRAINT "PropertyAdminAssignment_propertyId_ownershipType_fkey" FOREIGN KEY ("propertyId", "ownershipType") REFERENCES "Property"("id", "ownershipType") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Building" ADD CONSTRAINT "Building_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Floor" ADD CONSTRAINT "Floor_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoomType" ADD CONSTRAINT "RoomType_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_floorId_fkey" FOREIGN KEY ("floorId") REFERENCES "Floor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_roomTypeId_capacity_fkey" FOREIGN KEY ("roomTypeId", "capacity") REFERENCES "RoomType"("id", "sharingCapacity") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Bed" ADD CONSTRAINT "Bed_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PropertyAmenity" ADD CONSTRAINT "PropertyAmenity_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PropertyAmenity" ADD CONSTRAINT "PropertyAmenity_amenityId_fkey" FOREIGN KEY ("amenityId") REFERENCES "Amenity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PropertyRule" ADD CONSTRAINT "PropertyRule_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PropertyMedia" ADD CONSTRAINT "PropertyMedia_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Property" ADD CONSTRAINT property_ownership CHECK (("ownershipType" = 'APNASTAY' AND "partnerOrganizationId" IS NULL) OR ("ownershipType" = 'PARTNER' AND "partnerOrganizationId" IS NOT NULL));
ALTER TABLE "Property" ADD CONSTRAINT property_coordinates CHECK ((latitude IS NULL AND longitude IS NULL) OR (latitude IS NOT NULL AND longitude IS NOT NULL AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180));
ALTER TABLE "PropertyAdminAssignment" ADD CONSTRAINT assignment_internal_only CHECK ("ownershipType" = 'APNASTAY');
ALTER TABLE "RoomType" ADD CONSTRAINT room_type_capacity CHECK ("sharingCapacity" BETWEEN 1 AND 100);
ALTER TABLE "RoomType" ADD CONSTRAINT room_type_slug CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE "Amenity" ADD CONSTRAINT amenity_slug CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE "RoomType" ADD CONSTRAINT room_type_money CHECK (("monthlyRentPaise" IS NULL OR "monthlyRentPaise" > 0) AND ("depositPaise" IS NULL OR "depositPaise" >= 0));
ALTER TABLE "Room" ADD CONSTRAINT room_money CHECK (("monthlyRentPaise" IS NULL OR "monthlyRentPaise" > 0) AND ("depositPaise" IS NULL OR "depositPaise" >= 0));
ALTER TABLE "Bed" ADD CONSTRAINT bed_money CHECK ("rentOverridePaise" IS NULL OR "rentOverridePaise" > 0);
ALTER TABLE "PropertyMedia" ADD CONSTRAINT media_image_only CHECK ("mediaType" = 'IMAGE');
ALTER TABLE "PropertyMedia" ADD CONSTRAINT media_public_rendition CHECK ("listingStatus" <> 'PUBLISHED' OR ("storageKey" ~ '^/properties/[a-z0-9][a-z0-9-]*\.(jpg|jpeg|png|webp|avif)$' AND length(btrim("altText")) > 0));
CREATE UNIQUE INDEX media_one_cover ON "PropertyMedia" ("propertyId") WHERE "isCover" AND "listingStatus" = 'PUBLISHED';
-- Legacy covers were explicitly public. Preserve that intent; private uploads are never migrated here.
INSERT INTO "PropertyMedia" (id, "propertyId", "storageKey", "altText", "isCover", "listingStatus")
SELECT 'migrated-cover-' || l.id, l."propertyId", l."coverImagePath", p.name, true, 'PUBLISHED'
FROM "PublicPropertyListing" l JOIN "Property" p ON p.id = l."propertyId" WHERE l."coverImagePath" IS NOT NULL;

-- Serialize bed configuration against its room to enforce maximum capacity.
CREATE FUNCTION enforce_bed_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE maximum integer;
BEGIN
  SELECT capacity INTO maximum FROM "Room" WHERE id = NEW."roomId" FOR UPDATE;
  IF (SELECT count(*) FROM "Bed" WHERE "roomId" = NEW."roomId" AND id <> NEW.id) >= maximum THEN
    RAISE EXCEPTION 'Bed configuration exceeds capacity' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER bed_capacity BEFORE INSERT OR UPDATE OF "roomId" ON "Bed" FOR EACH ROW EXECUTE FUNCTION enforce_bed_capacity();
CREATE FUNCTION enforce_room_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "Floor" f JOIN "Building" b ON b.id = f."buildingId" JOIN "RoomType" rt ON rt."propertyId" = b."propertyId" WHERE f.id = NEW."floorId" AND rt.id = NEW."roomTypeId") THEN
    RAISE EXCEPTION 'Room type must belong to the physical property' USING ERRCODE = '23514';
  END IF;
  IF (SELECT count(*) FROM "Bed" WHERE "roomId" = NEW.id) > NEW.capacity THEN
    RAISE EXCEPTION 'Capacity below configured beds' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER room_scope BEFORE INSERT OR UPDATE ON "Room" FOR EACH ROW EXECUTE FUNCTION enforce_room_scope();
-- Parent reparenting is intentionally prohibited; move inventory through an audited future service.
CREATE FUNCTION inventory_parent_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (to_jsonb(NEW)->>TG_ARGV[0]) IS DISTINCT FROM (to_jsonb(OLD)->>TG_ARGV[0]) THEN
 RAISE EXCEPTION 'Inventory parent is immutable' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER building_parent BEFORE UPDATE ON "Building" FOR EACH ROW EXECUTE FUNCTION inventory_parent_immutable('propertyId');
CREATE TRIGGER floor_parent BEFORE UPDATE ON "Floor" FOR EACH ROW EXECUTE FUNCTION inventory_parent_immutable('buildingId');
CREATE TRIGGER room_type_parent BEFORE UPDATE ON "RoomType" FOR EACH ROW EXECUTE FUNCTION inventory_parent_immutable('propertyId');

-- Identical type/rent/deposit configurations only; occupied beds remain configured, never available.
CREATE VIEW "PublicRoomOffering" AS
SELECT p.id AS "propertyId", rt.slug, rt.name, rt."sharingCapacity",
 COALESCE(bed."rentOverridePaise", r."monthlyRentPaise", rt."monthlyRentPaise") AS "monthlyRentPaise",
 COALESCE(r."depositPaise", rt."depositPaise") AS "depositPaise",
 count(*) FILTER (WHERE bed.status = 'VACANT')::integer AS "availableBeds",
 count(*)::integer AS "configuredBeds"
FROM "Property" p JOIN "Building" b ON b."propertyId" = p.id AND b.status = 'ACTIVE'
JOIN "Floor" f ON f."buildingId" = b.id
JOIN "Room" r ON r."floorId" = f.id AND r.status = 'ACTIVE' AND r."isPublic"
JOIN "RoomType" rt ON rt.id = r."roomTypeId"
JOIN "Bed" bed ON bed."roomId" = r.id
WHERE p.status = 'ACTIVE'
GROUP BY p.id, rt.slug, rt.name, rt."sharingCapacity", COALESCE(bed."rentOverridePaise", r."monthlyRentPaise", rt."monthlyRentPaise"), COALESCE(r."depositPaise", rt."depositPaise");
CREATE VIEW "PropertyDiscovery" AS
SELECT p.id AS "propertyId", min(o."monthlyRentPaise") FILTER (WHERE o."availableBeds" > 0) AS "startingRentPaise",
 COALESCE(sum(o."availableBeds"), 0)::integer AS "availableBeds"
FROM "Property" p LEFT JOIN "PublicRoomOffering" o ON o."propertyId" = p.id GROUP BY p.id;

COMMIT;
