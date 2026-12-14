CREATE TYPE "SubscriptionBillingInterval" AS ENUM ('MONTHLY', 'YEARLY');
CREATE TYPE "SubscriptionPlanStatus" AS ENUM ('ACTIVE', 'INACTIVE');
CREATE TYPE "PartnerSubscriptionStatus" AS ENUM ('PENDING', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED', 'EXPIRED');
CREATE TYPE "SubscriptionPaymentState" AS ENUM ('ACTIVATION_PENDING', 'MANUALLY_ACTIVATED');
CREATE TYPE "SubscriptionEventType" AS ENUM ('CREATED', 'PLAN_REQUESTED', 'ACTIVATED', 'SUSPENDED', 'CANCELLED', 'PLAN_CHANGED', 'RENEWAL_CANCELLED');
CREATE TYPE "SubscriptionEventSource" AS ENUM ('PARTNER', 'SUPER_ADMIN', 'SYSTEM');

ALTER TABLE "PartnerOrganization"
  ADD COLUMN "brandName" TEXT,
  ADD COLUMN "businessEmail" TEXT,
  ADD COLUMN "billingEmail" TEXT,
  ADD COLUMN "phone" TEXT,
  ADD COLUMN "addressLine1" TEXT,
  ADD COLUMN "addressLine2" TEXT,
  ADD COLUMN "city" TEXT,
  ADD COLUMN "state" TEXT,
  ADD COLUMN "postalCode" TEXT,
  ADD COLUMN "authorizedRepresentative" TEXT;
ALTER TABLE "Invitation" ADD COLUMN "partnerOrganizationId" TEXT;
CREATE INDEX "Invitation_partnerOrganizationId_createdAt_idx" ON "Invitation"("partnerOrganizationId", "createdAt");
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_partnerOrganizationId_fkey" FOREIGN KEY ("partnerOrganizationId") REFERENCES "PartnerOrganization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Invitation" DROP CONSTRAINT invitation_scope;
ALTER TABLE "Invitation" ADD CONSTRAINT invitation_scope CHECK (
  ("kind" = 'SUPER_ADMIN_BOOTSTRAP' AND "propertyId" IS NULL AND "partnerOrganizationId" IS NULL AND "issuerId" IS NULL) OR
  ("kind" IN ('TENANT', 'PROPERTY_ADMIN') AND "propertyId" IS NOT NULL AND "partnerOrganizationId" IS NULL AND "issuerId" IS NOT NULL) OR
  ("kind" = 'PARTNER_REGISTRATION' AND "propertyId" IS NULL AND "partnerOrganizationId" IS NULL AND "issuerId" IS NULL) OR
  ("kind" = 'PARTNER_MEMBER' AND "propertyId" IS NULL AND "partnerOrganizationId" IS NOT NULL AND "issuerId" IS NOT NULL)
);

ALTER TABLE "RoomType" ADD COLUMN "partnerAvailableBeds" INTEGER;
ALTER TABLE "RoomType" ADD COLUMN "partnerTotalBeds" INTEGER;
ALTER TABLE "RoomType" ADD CONSTRAINT partner_offering_beds CHECK (("partnerAvailableBeds" IS NULL AND "partnerTotalBeds" IS NULL) OR ("partnerAvailableBeds" BETWEEN 0 AND 10000 AND "partnerTotalBeds" BETWEEN 0 AND 10000 AND "partnerAvailableBeds" <= "partnerTotalBeds"));
CREATE FUNCTION enforce_partner_offering_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."partnerAvailableBeds" IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM "Property" WHERE id = NEW."propertyId" AND "ownershipType" = 'PARTNER') THEN
      RAISE EXCEPTION 'Partner offering requires Partner property' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (SELECT 1 FROM "Room" WHERE "roomTypeId" = NEW.id) THEN
      RAISE EXCEPTION 'Partner offering cannot overlap operational rooms' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER partner_offering_scope BEFORE INSERT OR UPDATE OF "partnerAvailableBeds", "partnerTotalBeds" ON "RoomType" FOR EACH ROW EXECUTE FUNCTION enforce_partner_offering_scope();
CREATE FUNCTION enforce_room_not_partner_offering() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "RoomType" WHERE id = NEW."roomTypeId" AND "partnerAvailableBeds" IS NOT NULL) THEN
    RAISE EXCEPTION 'Operational room cannot use Partner listing offering' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER room_not_partner_offering BEFORE INSERT OR UPDATE OF "roomTypeId" ON "Room" FOR EACH ROW EXECUTE FUNCTION enforce_room_not_partner_offering();

CREATE TABLE "SubscriptionPlan" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "code" VARCHAR(40) NOT NULL UNIQUE,
  "name" VARCHAR(120) NOT NULL,
  "description" VARCHAR(500),
  "billingInterval" "SubscriptionBillingInterval" NOT NULL,
  "pricePaise" BIGINT NOT NULL,
  "currency" "Currency" NOT NULL DEFAULT 'INR',
  "publishedListingLimit" INTEGER NOT NULL,
  "status" "SubscriptionPlanStatus" NOT NULL DEFAULT 'ACTIVE',
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT subscription_plan_limits CHECK ("pricePaise" >= 0 AND "publishedListingLimit" > 0)
);
CREATE TABLE "PartnerSubscription" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL UNIQUE REFERENCES "PartnerOrganization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "planId" TEXT NOT NULL REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "requestedPlanId" TEXT REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "status" "PartnerSubscriptionStatus" NOT NULL DEFAULT 'PENDING',
  "paymentState" "SubscriptionPaymentState" NOT NULL DEFAULT 'ACTIVATION_PENDING',
  "startedAt" TIMESTAMPTZ(3),
  "currentPeriodEnd" TIMESTAMPTZ(3),
  "renewalAt" TIMESTAMPTZ(3),
  "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
  "cancelledAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT subscription_period CHECK ("currentPeriodEnd" IS NULL OR ("startedAt" IS NOT NULL AND "currentPeriodEnd" > "startedAt"))
);
CREATE INDEX "PartnerSubscription_status_currentPeriodEnd_idx" ON "PartnerSubscription"("status", "currentPeriodEnd");
CREATE INDEX "PartnerSubscription_planId_status_idx" ON "PartnerSubscription"("planId", "status");
CREATE TABLE "SubscriptionEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "subscriptionId" TEXT NOT NULL REFERENCES "PartnerSubscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "actorId" TEXT REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "type" "SubscriptionEventType" NOT NULL,
  "source" "SubscriptionEventSource" NOT NULL,
  "fromStatus" "PartnerSubscriptionStatus",
  "toStatus" "PartnerSubscriptionStatus",
  "fromPlanCode" VARCHAR(40),
  "toPlanCode" VARCHAR(40),
  "note" VARCHAR(500),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "SubscriptionEvent_subscriptionId_createdAt_idx" ON "SubscriptionEvent"("subscriptionId", "createdAt");
CREATE INDEX "SubscriptionEvent_actorId_createdAt_idx" ON "SubscriptionEvent"("actorId", "createdAt");
CREATE TRIGGER immutable_subscription_events BEFORE UPDATE OR DELETE ON "SubscriptionEvent" FOR EACH ROW EXECUTE FUNCTION protect_audit_events();

-- Partner offerings use the public RoomType fields without exposing operational Bed workflows.
CREATE OR REPLACE VIEW "PublicRoomOffering" AS
SELECT p.id AS "propertyId", rt.slug, rt.name, rt."sharingCapacity",
 COALESCE(bed."rentOverridePaise", r."monthlyRentPaise", rt."monthlyRentPaise") AS "monthlyRentPaise",
 COALESCE(r."depositPaise", rt."depositPaise") AS "depositPaise",
 count(*) FILTER (WHERE a.state = 'VACANT')::integer AS "availableBeds",
 count(*)::integer AS "configuredBeds"
FROM "Property" p JOIN "Building" b ON b."propertyId" = p.id AND b.status = 'ACTIVE'
JOIN "Floor" f ON f."buildingId" = b.id AND f.status = 'ACTIVE'
JOIN "Room" r ON r."floorId" = f.id AND r.status = 'ACTIVE' AND r."isPublic"
JOIN "RoomType" rt ON rt.id = r."roomTypeId" AND rt."partnerAvailableBeds" IS NULL
JOIN "Bed" bed ON bed."roomId" = r.id
JOIN "BedAvailability" a ON a."bedId" = bed.id
WHERE p.status = 'ACTIVE'
GROUP BY p.id, rt.slug, rt.name, rt."sharingCapacity", COALESCE(bed."rentOverridePaise", r."monthlyRentPaise", rt."monthlyRentPaise"), COALESCE(r."depositPaise", rt."depositPaise")
UNION ALL
SELECT p.id, rt.slug, rt.name, rt."sharingCapacity", rt."monthlyRentPaise", rt."depositPaise",
 rt."partnerAvailableBeds", rt."partnerTotalBeds"
FROM "RoomType" rt JOIN "Property" p ON p.id = rt."propertyId"
WHERE p."ownershipType" = 'PARTNER' AND p.status = 'ACTIVE' AND rt."partnerAvailableBeds" IS NOT NULL;

INSERT INTO "SubscriptionPlan" (id, code, name, description, "billingInterval", "pricePaise", "publishedListingLimit", "sortOrder", "updatedAt") VALUES
('90000000-0000-4000-8000-000000000001', 'STARTER_MONTHLY', 'Starter', 'One published PG listing', 'MONTHLY', 99900, 1, 1, CURRENT_TIMESTAMP),
('90000000-0000-4000-8000-000000000002', 'GROWTH_MONTHLY', 'Growth', 'Up to three published PG listings', 'MONTHLY', 249900, 3, 2, CURRENT_TIMESTAMP);

INSERT INTO "Amenity" (id, slug, name, category) VALUES
('91000000-0000-4000-8000-000000000001', 'wifi', 'WiFi', 'Utilities'),
('91000000-0000-4000-8000-000000000002', 'ac', 'AC', 'Comfort'),
('91000000-0000-4000-8000-000000000003', 'housekeeping', 'Housekeeping', 'Services'),
('91000000-0000-4000-8000-000000000004', 'security', 'Security', 'Safety'),
('91000000-0000-4000-8000-000000000005', 'kitchen', 'Kitchen', 'Common spaces'),
('91000000-0000-4000-8000-000000000006', 'parking', 'Parking', 'Utilities')
ON CONFLICT (slug) DO NOTHING;
