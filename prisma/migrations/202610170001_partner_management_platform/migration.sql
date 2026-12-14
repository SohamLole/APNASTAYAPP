-- Partner management is licensed per physical PG and tenant capacity.
ALTER TABLE "Property"
  ADD COLUMN "subscriptionTenantLimit" INTEGER NOT NULL DEFAULT 50,
  ADD COLUMN "layoutConfiguredAt" TIMESTAMPTZ(3);

ALTER TABLE "SubscriptionPlan"
  ADD COLUMN "propertyBasePricePaise" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "includedTenantsPerProperty" INTEGER NOT NULL DEFAULT 50,
  ADD COLUMN "additionalTenantPricePaise" BIGINT NOT NULL DEFAULT 0;

ALTER TABLE "RoomType"
  ADD COLUMN "dailyRentPaise" BIGINT,
  ADD COLUMN "maintenancePaise" BIGINT;

CREATE TYPE "AccommodationKind" AS ENUM ('ROOM', 'FLAT');

ALTER TABLE "Room"
  ADD COLUMN "kind" "AccommodationKind" NOT NULL DEFAULT 'ROOM',
  ADD COLUMN "dailyRentPaise" BIGINT,
  ADD COLUMN "maintenancePaise" BIGINT;

ALTER TABLE "Bed"
  ADD COLUMN "dailyRentOverridePaise" BIGINT,
  ADD COLUMN "depositOverridePaise" BIGINT,
  ADD COLUMN "maintenanceOverridePaise" BIGINT;

-- Public discovery exposes the complete published price card while operational
-- layouts continue to derive availability from real bed assignments.
CREATE OR REPLACE VIEW "PublicRoomOffering" AS
SELECT p.id AS "propertyId", rt.slug, rt.name, rt."sharingCapacity",
 COALESCE(bed."rentOverridePaise", r."monthlyRentPaise", rt."monthlyRentPaise") AS "monthlyRentPaise",
 COALESCE(bed."depositOverridePaise", r."depositPaise", rt."depositPaise") AS "depositPaise",
 count(*) FILTER (WHERE a.state = 'VACANT')::integer AS "availableBeds",
 count(*)::integer AS "configuredBeds",
 COALESCE(bed."dailyRentOverridePaise", r."dailyRentPaise", rt."dailyRentPaise") AS "dailyRentPaise",
 COALESCE(bed."maintenanceOverridePaise", r."maintenancePaise", rt."maintenancePaise") AS "maintenancePaise"
FROM "Property" p JOIN "Building" b ON b."propertyId" = p.id AND b.status = 'ACTIVE'
JOIN "Floor" f ON f."buildingId" = b.id AND f.status = 'ACTIVE'
JOIN "Room" r ON r."floorId" = f.id AND r.status = 'ACTIVE' AND r."isPublic"
JOIN "RoomType" rt ON rt.id = r."roomTypeId" AND rt."partnerAvailableBeds" IS NULL
JOIN "Bed" bed ON bed."roomId" = r.id
JOIN "BedAvailability" a ON a."bedId" = bed.id
WHERE p.status = 'ACTIVE'
GROUP BY p.id, rt.slug, rt.name, rt."sharingCapacity",
 COALESCE(bed."rentOverridePaise", r."monthlyRentPaise", rt."monthlyRentPaise"),
 COALESCE(bed."depositOverridePaise", r."depositPaise", rt."depositPaise"),
 COALESCE(bed."dailyRentOverridePaise", r."dailyRentPaise", rt."dailyRentPaise"),
 COALESCE(bed."maintenanceOverridePaise", r."maintenancePaise", rt."maintenancePaise")
UNION ALL
SELECT p.id, rt.slug, rt.name, rt."sharingCapacity", rt."monthlyRentPaise", rt."depositPaise",
 rt."partnerAvailableBeds", rt."partnerTotalBeds", rt."dailyRentPaise", rt."maintenancePaise"
FROM "RoomType" rt JOIN "Property" p ON p.id = rt."propertyId"
WHERE p."ownershipType" = 'PARTNER' AND p.status = 'ACTIVE' AND rt."partnerAvailableBeds" IS NOT NULL;

ALTER TABLE "Property"
  ADD CONSTRAINT "property_subscription_tenant_limit" CHECK ("subscriptionTenantLimit" BETWEEN 1 AND 10000);

ALTER TABLE "SubscriptionPlan"
  ADD CONSTRAINT "subscription_plan_property_pricing" CHECK (
    "propertyBasePricePaise" >= 0
    AND "includedTenantsPerProperty" >= 0
    AND "additionalTenantPricePaise" >= 0
  );

ALTER TABLE "RoomType"
  ADD CONSTRAINT "room_type_partner_prices" CHECK (
    ("dailyRentPaise" IS NULL OR "dailyRentPaise" >= 0)
    AND ("maintenancePaise" IS NULL OR "maintenancePaise" >= 0)
  );

ALTER TABLE "Room"
  ADD CONSTRAINT "room_partner_prices" CHECK (
    ("dailyRentPaise" IS NULL OR "dailyRentPaise" >= 0)
    AND ("maintenancePaise" IS NULL OR "maintenancePaise" >= 0)
  );

ALTER TABLE "Bed"
  ADD CONSTRAINT "bed_partner_prices" CHECK (
    ("dailyRentOverridePaise" IS NULL OR "dailyRentOverridePaise" >= 0)
    AND ("depositOverridePaise" IS NULL OR "depositOverridePaise" >= 0)
    AND ("maintenanceOverridePaise" IS NULL OR "maintenanceOverridePaise" >= 0)
  );

-- Existing plans retain their organization fee and now receive a modest
-- per-property base. Super Admin can revise these commercial values later.
UPDATE "SubscriptionPlan"
SET "propertyBasePricePaise" = CASE
      WHEN "billingInterval" = 'YEARLY' THEN 600000
      ELSE 50000
    END,
    "includedTenantsPerProperty" = 50,
    "additionalTenantPricePaise" = CASE
      WHEN "billingInterval" = 'YEARLY' THEN 6000
      ELSE 500
    END;
