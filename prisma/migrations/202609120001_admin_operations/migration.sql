BEGIN;
-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED', 'CHECKED_IN', 'CHECKED_OUT');

-- CreateEnum
CREATE TYPE "BookingSource" AS ENUM ('ADMIN', 'PUBLIC');

-- AlterTable
ALTER TABLE "Floor" ADD COLUMN     "status" "PropertyStatus" NOT NULL DEFAULT 'ACTIVE';

-- AlterTable
ALTER TABLE "Tenancy" ADD COLUMN     "actualCheckInDate" DATE,
ADD COLUMN     "actualCheckoutDate" DATE,
ADD COLUMN     "expectedCheckoutDate" DATE;

-- CreateTable
CREATE TABLE "RoomAmenity" (
    "roomId" TEXT NOT NULL,
    "amenityId" TEXT NOT NULL,

    CONSTRAINT "RoomAmenity_pkey" PRIMARY KEY ("roomId","amenityId")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "roomTypeId" TEXT NOT NULL,
    "bedId" TEXT,
    "plannedCheckIn" DATE NOT NULL,
    "expectedCheckoutDate" DATE,
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING',
    "source" "BookingSource" NOT NULL DEFAULT 'ADMIN',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BedAssignment" (
    "id" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "bedId" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BedAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Booking_tenancyId_key" ON "Booking"("tenancyId");

-- CreateIndex
CREATE INDEX "Booking_propertyId_status_plannedCheckIn_idx" ON "Booking"("propertyId", "status", "plannedCheckIn");

-- CreateIndex
CREATE INDEX "Booking_bedId_idx" ON "Booking"("bedId");

-- CreateIndex
CREATE INDEX "BedAssignment_tenancyId_startsOn_idx" ON "BedAssignment"("tenancyId", "startsOn");

-- CreateIndex
CREATE INDEX "BedAssignment_bedId_startsOn_idx" ON "BedAssignment"("bedId", "startsOn");

-- CreateIndex
CREATE INDEX "Tenancy_propertyId_expectedCheckoutDate_idx" ON "Tenancy"("propertyId", "expectedCheckoutDate");

-- AddForeignKey
ALTER TABLE "RoomAmenity" ADD CONSTRAINT "RoomAmenity_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoomAmenity" ADD CONSTRAINT "RoomAmenity_amenityId_fkey" FOREIGN KEY ("amenityId") REFERENCES "Amenity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "RoomType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "Bed"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BedAssignment" ADD CONSTRAINT "BedAssignment_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BedAssignment" ADD CONSTRAINT "BedAssignment_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "Bed"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Legacy flags have no resident/booking provenance. Preserve them as blocked inventory,
-- never invent historical people or release those beds as vacant during migration.
UPDATE "Bed" SET status = 'UNAVAILABLE' WHERE status IN ('OCCUPIED', 'RESERVED');
ALTER TABLE "Bed" ADD CONSTRAINT bed_operational_status CHECK (status IN ('VACANT', 'MAINTENANCE', 'UNAVAILABLE'));
ALTER TABLE "Booking" ADD CONSTRAINT booking_dates CHECK ("expectedCheckoutDate" IS NULL OR "expectedCheckoutDate" > "plannedCheckIn");
ALTER TABLE "Booking" ADD CONSTRAINT booking_actor FOREIGN KEY ("createdBy") REFERENCES "User"(id) ON DELETE RESTRICT;
ALTER TABLE "Tenancy" ADD CONSTRAINT tenancy_dates CHECK (
 ("actualCheckoutDate" IS NULL OR ("actualCheckInDate" IS NOT NULL AND "actualCheckoutDate" >= "actualCheckInDate")) AND
 ("expectedCheckoutDate" IS NULL OR "expectedCheckIn" IS NULL OR "expectedCheckoutDate" > "expectedCheckIn"));
ALTER TABLE "BedAssignment" ADD CONSTRAINT assignment_dates CHECK ("endsOn" IS NULL OR "endsOn" >= "startsOn");
CREATE UNIQUE INDEX one_current_stay_per_tenant ON "Tenancy" ("tenantId") WHERE "startedAt" IS NOT NULL AND "endedAt" IS NULL;
CREATE UNIQUE INDEX one_current_assignment_per_bed ON "BedAssignment" ("bedId") WHERE "endsOn" IS NULL;
CREATE UNIQUE INDEX one_current_assignment_per_stay ON "BedAssignment" ("tenancyId") WHERE "endsOn" IS NULL;
CREATE UNIQUE INDEX one_confirmed_hold_per_bed ON "Booking" ("bedId") WHERE status = 'CONFIRMED' AND "bedId" IS NOT NULL;
CREATE INDEX invitation_pending_property ON "Invitation" ("propertyId", "expiresAt") WHERE "consumedAt" IS NULL AND "revokedAt" IS NULL;
CREATE TRIGGER room_parent BEFORE UPDATE ON "Room" FOR EACH ROW EXECUTE FUNCTION inventory_parent_immutable('floorId');
CREATE TRIGGER bed_parent BEFORE UPDATE ON "Bed" FOR EACH ROW EXECUTE FUNCTION inventory_parent_immutable('roomId');
CREATE TRIGGER tenancy_property_parent BEFORE UPDATE ON "Tenancy" FOR EACH ROW EXECUTE FUNCTION inventory_parent_immutable('propertyId');
CREATE TRIGGER tenancy_tenant_parent BEFORE UPDATE ON "Tenancy" FOR EACH ROW EXECUTE FUNCTION inventory_parent_immutable('tenantId');

CREATE FUNCTION enforce_booking_operation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE scope_id TEXT;
BEGIN
 IF TG_OP = 'UPDATE' THEN
  IF NEW."propertyId" <> OLD."propertyId" OR NEW."tenancyId" <> OLD."tenancyId" OR NEW."createdBy" <> OLD."createdBy" THEN
   RAISE EXCEPTION 'Booking ownership is immutable' USING ERRCODE = '23514';
  END IF;
  IF NEW.status <> OLD.status AND NOT (
   (OLD.status = 'PENDING' AND NEW.status IN ('CONFIRMED','CANCELLED','EXPIRED')) OR
   (OLD.status = 'CONFIRMED' AND NEW.status IN ('CHECKED_IN','CANCELLED','EXPIRED')) OR
   (OLD.status = 'CHECKED_IN' AND NEW.status = 'CHECKED_OUT')) THEN
   RAISE EXCEPTION 'Invalid booking transition' USING ERRCODE = '23514';
  END IF;
  IF OLD.status IN ('CANCELLED','EXPIRED','CHECKED_OUT') AND NEW IS DISTINCT FROM OLD THEN
   RAISE EXCEPTION 'Completed booking is immutable' USING ERRCODE = '23514';
  END IF;
 END IF;
 IF NOT EXISTS (SELECT 1 FROM "Tenancy" t JOIN "RoomType" rt ON rt."propertyId" = t."propertyId"
  WHERE t.id = NEW."tenancyId" AND t."propertyId" = NEW."propertyId" AND rt.id = NEW."roomTypeId") THEN
  RAISE EXCEPTION 'Booking scope mismatch' USING ERRCODE = '23514';
 END IF;
 IF NEW."bedId" IS NOT NULL THEN
  PERFORM 1 FROM "Bed" WHERE id = NEW."bedId" FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM "Bed" b JOIN "Room" r ON r.id = b."roomId" WHERE b.id = NEW."bedId" AND r."roomTypeId" = NEW."roomTypeId") THEN
   RAISE EXCEPTION 'Booking bed mismatch' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'CONFIRMED' THEN
   IF NOT EXISTS (SELECT 1 FROM "Bed" b JOIN "Room" r ON r.id = b."roomId" JOIN "Floor" f ON f.id = r."floorId"
    JOIN "Building" g ON g.id = f."buildingId" JOIN "Property" p ON p.id = g."propertyId"
    WHERE b.id = NEW."bedId" AND b.status = 'VACANT' AND r.status = 'ACTIVE' AND f.status = 'ACTIVE' AND g.status = 'ACTIVE' AND p.status = 'ACTIVE')
    OR EXISTS (SELECT 1 FROM "BedAssignment" WHERE "bedId" = NEW."bedId" AND "endsOn" IS NULL) THEN
     RAISE EXCEPTION 'Bed unavailable for reservation' USING ERRCODE = '23514';
   END IF;
  END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER booking_operation BEFORE INSERT OR UPDATE ON "Booking" FOR EACH ROW EXECUTE FUNCTION enforce_booking_operation();

CREATE FUNCTION enforce_assignment_operation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'UPDATE' THEN
  IF NEW."tenancyId" <> OLD."tenancyId" OR NEW."bedId" <> OLD."bedId" OR NEW."startsOn" <> OLD."startsOn" OR OLD."endsOn" IS NOT NULL THEN
   RAISE EXCEPTION 'Assignment history is immutable' USING ERRCODE = '23514';
  END IF;
 END IF;
 PERFORM 1 FROM "Bed" WHERE id = NEW."bedId" FOR UPDATE;
 IF NEW."endsOn" IS NULL THEN
  IF NOT EXISTS (SELECT 1 FROM "Bed" b JOIN "Room" r ON r.id = b."roomId" JOIN "Floor" f ON f.id = r."floorId"
   JOIN "Building" g ON g.id = f."buildingId" JOIN "Property" p ON p.id = g."propertyId" JOIN "Tenancy" t ON t."propertyId" = p.id
   WHERE b.id = NEW."bedId" AND t.id = NEW."tenancyId" AND t."startedAt" IS NOT NULL AND t."endedAt" IS NULL
   AND b.status = 'VACANT' AND r.status = 'ACTIVE' AND f.status = 'ACTIVE' AND g.status = 'ACTIVE' AND p.status = 'ACTIVE') THEN
   RAISE EXCEPTION 'Assignment requires eligible bed and active scoped tenancy' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM "Booking" WHERE "bedId" = NEW."bedId" AND status = 'CONFIRMED' AND "tenancyId" <> NEW."tenancyId") THEN
   RAISE EXCEPTION 'Bed held for another stay' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER assignment_operation BEFORE INSERT OR UPDATE ON "BedAssignment" FOR EACH ROW EXECUTE FUNCTION enforce_assignment_operation();

CREATE FUNCTION protect_used_bed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status <> OLD.status AND NEW.status <> 'VACANT' AND (
  EXISTS (SELECT 1 FROM "BedAssignment" WHERE "bedId" = NEW.id AND "endsOn" IS NULL) OR
  EXISTS (SELECT 1 FROM "Booking" WHERE "bedId" = NEW.id AND status = 'CONFIRMED')) THEN
  RAISE EXCEPTION 'Occupied or reserved bed cannot be blocked' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER protect_used_bed BEFORE UPDATE ON "Bed" FOR EACH ROW EXECUTE FUNCTION protect_used_bed();

-- One live source for both private occupancy and public availability.
CREATE VIEW "BedAvailability" AS
SELECT bed.id AS "bedId", p.id AS "propertyId",
 CASE WHEN EXISTS (SELECT 1 FROM "BedAssignment" a WHERE a."bedId" = bed.id AND a."endsOn" IS NULL) THEN 'OCCUPIED'
 WHEN EXISTS (SELECT 1 FROM "Booking" k WHERE k."bedId" = bed.id AND k.status = 'CONFIRMED') THEN 'RESERVED'
 WHEN p.status <> 'ACTIVE' OR b.status <> 'ACTIVE' OR f.status <> 'ACTIVE' OR r.status IN ('INACTIVE','UNAVAILABLE') THEN 'UNAVAILABLE'
 WHEN r.status = 'MAINTENANCE' OR bed.status = 'MAINTENANCE' THEN 'MAINTENANCE'
 WHEN bed.status = 'UNAVAILABLE' THEN 'UNAVAILABLE' ELSE 'VACANT' END AS state
FROM "Bed" bed JOIN "Room" r ON r.id = bed."roomId" JOIN "Floor" f ON f.id = r."floorId"
JOIN "Building" b ON b.id = f."buildingId" JOIN "Property" p ON p.id = b."propertyId";
CREATE OR REPLACE VIEW "PublicRoomOffering" AS
SELECT p.id AS "propertyId", rt.slug, rt.name, rt."sharingCapacity",
 COALESCE(bed."rentOverridePaise", r."monthlyRentPaise", rt."monthlyRentPaise") AS "monthlyRentPaise",
 COALESCE(r."depositPaise", rt."depositPaise") AS "depositPaise",
 count(*) FILTER (WHERE a.state = 'VACANT')::integer AS "availableBeds", count(*)::integer AS "configuredBeds"
FROM "Property" p JOIN "Building" b ON b."propertyId" = p.id AND b.status = 'ACTIVE'
JOIN "Floor" f ON f."buildingId" = b.id AND f.status = 'ACTIVE'
JOIN "Room" r ON r."floorId" = f.id AND r.status = 'ACTIVE' AND r."isPublic"
JOIN "RoomType" rt ON rt.id = r."roomTypeId" JOIN "Bed" bed ON bed."roomId" = r.id
JOIN "BedAvailability" a ON a."bedId" = bed.id
WHERE p.status = 'ACTIVE'
GROUP BY p.id, rt.slug, rt.name, rt."sharingCapacity", COALESCE(bed."rentOverridePaise", r."monthlyRentPaise", rt."monthlyRentPaise"), COALESCE(r."depositPaise", rt."depositPaise");
COMMIT;
