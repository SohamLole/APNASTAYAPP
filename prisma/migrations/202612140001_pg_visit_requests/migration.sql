CREATE TYPE "PropertyVisitWindow" AS ENUM ('MORNING', 'AFTERNOON', 'EVENING');
CREATE TYPE "PropertyVisitStatus" AS ENUM ('REQUESTED', 'CONFIRMED', 'DECLINED', 'CANCELLED');

ALTER TABLE "PropertyEnquiry"
    ADD COLUMN "intendedMoveInDate" DATE,
    ADD COLUMN "visitPreferredDate" DATE,
    ADD COLUMN "visitPreferredWindow" "PropertyVisitWindow",
    ADD COLUMN "visitStatus" "PropertyVisitStatus",
    ADD COLUMN "visitScheduledFor" TIMESTAMPTZ(3),
    ADD CONSTRAINT "PropertyEnquiry_visit_fields_check" CHECK (
        ("visitStatus" IS NULL AND "intendedMoveInDate" IS NULL AND "visitPreferredDate" IS NULL
            AND "visitPreferredWindow" IS NULL AND "visitScheduledFor" IS NULL)
        OR
        ("visitStatus" IS NOT NULL AND "visitPreferredDate" IS NOT NULL AND "visitPreferredWindow" IS NOT NULL
            AND ("visitStatus" IN ('CONFIRMED', 'CANCELLED')) = ("visitScheduledFor" IS NOT NULL))
    );
