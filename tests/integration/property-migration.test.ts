import "dotenv/config";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { expect, it } from "vitest";

it("migrates populated Prompt 2 partner listings without losing names, publication or relationships", async () => {
  const url = process.env.TEST_DATABASE_URL;
  if (
    !url ||
    !new URL(url).pathname.endsWith("_test") ||
    url === process.env.DATABASE_URL
  )
    throw new Error("Requires a separate test database.");
  const client = new Client({ connectionString: url });
  const schema = `migration_${randomUUID().replaceAll("-", "")}`;
  await client.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    for (const migration of [
      "202609100001_foundation",
      "202609100002_security_constraints",
      "202609100003_public_listings",
    ])
      await client.query(
        readFileSync(`prisma/migrations/${migration}/migration.sql`, "utf8"),
      );
    await client.query(
      `INSERT INTO "PartnerOrganization" (id, "legalName", "updatedAt") VALUES ('partner', 'Legacy partner', now())`,
    );
    await client.query(
      `INSERT INTO "Property" (id, name, code, "updatedAt") VALUES ('internal', 'Legacy APNASTAY', 'LEGACY', now())`,
    );
    await client.query(
      `INSERT INTO "PublicPropertyListing" (id, slug, "propertyId", "listingStatus", "updatedAt") VALUES ('internal-listing', 'legacy-internal', 'internal', 'PUBLISHED', now())`,
    );
    await client.query(
      `INSERT INTO "PublicPropertyListing" (id, slug, "partnerOrganizationId", "partnerPropertyName", "listingStatus", "startingRentPaise", "updatedAt") VALUES ('partner-a', 'legacy-partner-a', 'partner', 'Legacy Baner', 'PUBLISHED', 1234567, now()), ('partner-b', 'legacy-partner-b', 'partner', 'Legacy Wakad', 'PAUSED', NULL, now())`,
    );
    await client.query(
      readFileSync(
        "prisma/migrations/202609110001_property_inventory/migration.sql",
        "utf8",
      ),
    );
    const { rows } = await client.query(
      `SELECT l.slug, l."listingStatus", l."startingRentPaise", p.name, p."ownershipType", p."partnerOrganizationId" FROM "PublicPropertyListing" l JOIN "Property" p ON p.id = l."propertyId" ORDER BY l.slug`,
    );
    expect(rows).toEqual([
      {
        slug: "legacy-internal",
        listingStatus: "PUBLISHED",
        startingRentPaise: null,
        name: "Legacy APNASTAY",
        ownershipType: "APNASTAY",
        partnerOrganizationId: null,
      },
      {
        slug: "legacy-partner-a",
        listingStatus: "PUBLISHED",
        startingRentPaise: "1234567",
        name: "Legacy Baner",
        ownershipType: "PARTNER",
        partnerOrganizationId: "partner",
      },
      {
        slug: "legacy-partner-b",
        listingStatus: "PAUSED",
        startingRentPaise: null,
        name: "Legacy Wakad",
        ownershipType: "PARTNER",
        partnerOrganizationId: "partner",
      },
    ]);
    expect(
      (await client.query('SELECT count(*) FROM "PropertyDiscovery"')).rows[0]
        .count,
    ).toBe("3");
    await client.query(
      `INSERT INTO "Building" (id, "propertyId", code, name) VALUES ('legacy-building', 'internal', 'A', 'Legacy building')`,
    );
    await client.query(
      `INSERT INTO "Floor" (id, "buildingId", name, number) VALUES ('legacy-floor', 'legacy-building', 'First', 1)`,
    );
    await client.query(
      `INSERT INTO "RoomType" (id, "propertyId", slug, name, "sharingCapacity") VALUES ('legacy-type', 'internal', 'double', 'Double', 2)`,
    );
    await client.query(
      `INSERT INTO "Room" (id, "floorId", "roomTypeId", name, capacity) VALUES ('legacy-room', 'legacy-floor', 'legacy-type', '101', 2)`,
    );
    await client.query(
      `INSERT INTO "Bed" (id, "roomId", "bedCode", status) VALUES ('legacy-occupied', 'legacy-room', 'A', 'OCCUPIED'), ('legacy-reserved', 'legacy-room', 'B', 'RESERVED')`,
    );
    await client.query(
      readFileSync(
        "prisma/migrations/202609120001_admin_operations/migration.sql",
        "utf8",
      ),
    );
    expect(
      (await client.query('SELECT status FROM "Bed" ORDER BY id')).rows,
    ).toEqual([{ status: "UNAVAILABLE" }, { status: "UNAVAILABLE" }]);
    expect(
      (await client.query('SELECT count(*) FROM "BedAssignment"')).rows[0]
        .count,
    ).toBe("0");
    expect(
      (await client.query('SELECT count(*) FROM "Booking"')).rows[0].count,
    ).toBe("0");
    expect(
      (
        await client.query(
          'SELECT state FROM "BedAvailability" ORDER BY "bedId"',
        )
      ).rows,
    ).toEqual([{ state: "UNAVAILABLE" }, { state: "UNAVAILABLE" }]);
  } finally {
    await client.query("ROLLBACK");
    await client.query("SET search_path TO public");
    // Only the generated schema created by this test, never the shared public schema.
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await client.end();
  }
});
