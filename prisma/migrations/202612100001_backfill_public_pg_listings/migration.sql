-- Publish existing portal-created PGs with no listing, respecting partner entitlements.
WITH candidates AS (
  SELECT p.*,
    row_number() OVER (
      PARTITION BY p."partnerOrganizationId" ORDER BY p."createdAt", p.id
    ) AS partner_rank
  FROM "Property" p
  WHERE p.status = 'ACTIVE' AND NOT p."isDevelopmentFixture"
    AND NOT EXISTS (SELECT 1 FROM "PublicPropertyListing" l WHERE l."propertyId" = p.id)
    AND EXISTS (
      SELECT 1 FROM "AuditEvent" a
      WHERE a."propertyId" = p.id AND a."subjectId" = p.id
        AND a."subjectType" = 'Property'
        AND ((p."ownershipType" = 'APNASTAY' AND a.action = 'PROPERTY_CREATED')
          OR (p."ownershipType" = 'PARTNER' AND a.action = 'PARTNER_PROPERTY_CREATED'))
    )
), partner_slots AS (
  SELECT o.id, plan."publishedListingLimit" - (
    SELECT count(*) FROM "PublicPropertyListing" l
    JOIN "Property" p ON p.id = l."propertyId"
    WHERE p."partnerOrganizationId" = o.id AND l."listingStatus" = 'PUBLISHED'
  ) AS remaining
  FROM "PartnerOrganization" o
  JOIN "PartnerSubscription" s ON s."organizationId" = o.id
  JOIN "SubscriptionPlan" plan ON plan.id = s."planId"
  WHERE o.status = 'ACTIVE' AND s.status = 'ACTIVE'
    AND s."startedAt" <= now() AND s."currentPeriodEnd" > now()
)
INSERT INTO "PublicPropertyListing"
  (id, "propertyId", slug, "listingStatus", "publicLocationLabel", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, p.id, 'pg-' || gen_random_uuid()::text, 'PUBLISHED',
  CASE
    WHEN char_length(concat_ws(', ', nullif(p.locality, ''), nullif(p.city, ''))) <= 160
      THEN nullif(concat_ws(', ', nullif(p.locality, ''), nullif(p.city, '')), '')
    ELSE left(p.city, 160)
  END,
  p."createdAt", now()
FROM candidates p
LEFT JOIN partner_slots s ON s.id = p."partnerOrganizationId"
WHERE p."ownershipType" = 'APNASTAY' OR p.partner_rank <= s.remaining
ON CONFLICT ("propertyId") DO NOTHING;
