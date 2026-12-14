import "dotenv/config";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { fixturePassword, fixtureUsers } from "./fixtures";

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (
    !url ||
    !new URL(url).pathname.endsWith("_test") ||
    url === process.env.DATABASE_URL
  )
    throw new Error("Refusing to seed a non-test database.");
  execFileSync(
    process.execPath,
    [path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"],
    { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" },
  );
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
  });
  try {
    await db.$executeRawUnsafe(
      'TRUNCATE "User", "Property", "PartnerOrganization", "CorporateAccount", "AuditEvent", "RateLimitBucket" CASCADE',
    );
    const property = await db.property.create({
      data: { name: "FICTIONAL E2E PROPERTY", code: "E2E-ONLY" },
    });
    const password = await hash(fixturePassword);
    for (const fixture of fixtureUsers) {
      const user = await db.user.create({
        data: {
          name: `FICTIONAL ${fixture.context}`,
          email: fixture.email,
          status: "ENABLED",
          emailVerified: true,
          internalRole:
            fixture.context === "admin"
              ? "PROPERTY_ADMIN"
              : fixture.context === "super-admin"
                ? "SUPER_ADMIN"
                : "NONE",
        },
      });
      await db.account.create({
        data: {
          userId: user.id,
          accountId: user.id,
          providerId: "credential",
          password,
        },
      });
      if (fixture.context === "admin")
        await db.propertyAdminAssignment.create({
          data: { userId: user.id, propertyId: property.id },
        });
      if (fixture.context === "tenant")
        await db.tenantProfile.create({
          data: {
            userId: user.id,
            tenancies: { create: { propertyId: property.id } },
          },
        });
      if (fixture.context === "partner")
        await db.partnerOrganization.create({
          data: {
            legalName: "FICTIONAL E2E PARTNER",
            memberships: { create: { userId: user.id, role: "OWNER" } },
          },
        });
      if (fixture.context === "corporate")
        await db.corporateAccount.create({
          data: {
            legalName: "FICTIONAL E2E EMPLOYER",
            memberships: { create: { userId: user.id, role: "FINANCE" } },
          },
        });
    }
    const invited = await db.user.create({
      data: {
        name: "FICTIONAL INVITED RESIDENT",
        email: "e2e-invited@example.invalid",
        tenantProfile: {
          create: { tenancies: { create: { propertyId: property.id } } },
        },
      },
    });
    const issuer = await db.user.findUniqueOrThrow({
      where: { email: "e2e-admin@example.invalid" },
    });
    const token = randomBytes(32).toString("base64url");
    await db.invitation.create({
      data: {
        kind: "TENANT",
        userId: invited.id,
        issuerId: issuer.id,
        propertyId: property.id,
        email: invited.email,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        expiresAt: new Date(Date.now() + 3600000),
      },
    });
    process.env.E2E_ACTIVATION_TOKEN = token;
  } finally {
    await db.$disconnect();
  }
}
