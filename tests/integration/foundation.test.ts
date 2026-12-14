import "dotenv/config";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  beforeAll,
  afterAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { getDb } from "@/database/client";
import { getAuth } from "@/server/auth/auth";
import { hashPassword } from "@/server/auth/password";
import { createToken, hashToken } from "@/server/security/tokens";
import {
  activateInvitation,
  inviteTenant,
  invitePropertyAdmin,
  reissueInvitation,
} from "@/server/auth/invitations";
import {
  getAssignedTenancy,
  getOwnTenancy,
  listAssignedTenancies,
  getCorporateBillingResponsibilities,
} from "@/server/repositories/tenancies";
import { consumeLimit } from "@/server/security/rate-limit";
import { POST as publicAuthPost } from "@/app/api/auth/[...all]/route";
import { POST as activatePost } from "@/app/api/invitations/activate/route";
import { POST as enquire } from "@/app/api/pg/enquiries/route";
import { POST as changeEnquiryStatus } from "@/app/api/pg/enquiries/status/route";
import { POST as changeVisitStatus } from "@/app/api/pg/visits/status/route";
import { visitDates } from "@/domain/discovery/visits";
import { localDateTimeToIso } from "@/domain/operations/time";
import { listEnquiries } from "@/server/repositories/enquiries";

const requestContext = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({
  headers: async () => requestContext.headers,
}));

const id = {
  admin: randomUUID(),
  tenant: randomUUID(),
  otherTenant: randomUUID(),
  partner: randomUUID(),
  corporate: randomUUID(),
  superAdmin: randomUUID(),
  p1: randomUUID(),
  p2: randomUUID(),
  t1: randomUUID(),
  t2: randomUUID(),
  stay1: randomUUID(),
  stay2: randomUUID(),
  company: randomUUID(),
};
const passphrase = "Fictional integration test passphrase only";
const origin = "http://localhost:3000";
let passwordHash: string;
let clientNumber = 1;
let bootstrapVerified = false;

async function authenticate(userId: string) {
  const user = await getDb().user.findUniqueOrThrow({ where: { id: userId } });
  // Independent clients keep the built-in per-client limiter enabled during scope tests.
  const response = await getAuth().handler(
    new Request(`${origin}/api/auth/sign-in/email`, {
      method: "POST",
      headers: {
        origin,
        "Content-Type": "application/json",
        "x-forwarded-for": `198.51.100.${clientNumber++}`,
      },
      body: JSON.stringify({ email: user.email, password: passphrase }),
    }),
  );
  expect(response.status).toBe(200);
  requestContext.headers = new Headers({
    cookie: response.headers
      .getSetCookie()
      .map((cookie) => cookie.split(";")[0])
      .join("; "),
  });
  return response;
}

beforeAll(async () => {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  if (
    !databaseUrl ||
    !new URL(databaseUrl).pathname.endsWith("_test") ||
    databaseUrl === process.env.DATABASE_URL
  )
    throw new Error(
      "Integration tests require a separate disposable TEST_DATABASE_URL ending in _test.",
    );
  process.env.DATABASE_URL = databaseUrl;
  process.env.EMAIL_PROVIDER = "development";
  process.env.APP_URL = origin;
  execFileSync(
    process.execPath,
    [path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"],
    { env: process.env, stdio: "pipe" },
  );
  const db = getDb();
  // Guarded disposable test database only. Never run against the application DB.
  await db.$executeRawUnsafe(
    'TRUNCATE "User", "Property", "PartnerOrganization", "CorporateAccount", "AuditEvent", "RateLimitBucket" CASCADE',
  );
  const bootstrapCommand = [
    "--conditions=react-server",
    "--import",
    "tsx",
    "scripts/setup/bootstrap.ts",
  ];
  const bootstrapEnv = {
    ...process.env,
    BOOTSTRAP_EMAIL: "bootstrap-test@example.invalid",
    BOOTSTRAP_NAME: "FICTIONAL BOOTSTRAP OPERATOR",
    BOOTSTRAP_CONFIRM: "CREATE_INITIAL_SUPER_ADMIN",
  };
  execFileSync(process.execPath, bootstrapCommand, {
    env: bootstrapEnv,
    stdio: "pipe",
  });
  const initial = await db.user.findUniqueOrThrow({
    where: { email: bootstrapEnv.BOOTSTRAP_EMAIL },
    include: { accounts: true, invitations: true },
  });
  expect(initial.internalRole).toBe("SUPER_ADMIN");
  expect(initial.status).toBe("INVITED");
  expect(initial.emailVerified).toBe(false);
  expect(initial.accounts).toHaveLength(0);
  expect(() =>
    execFileSync(process.execPath, bootstrapCommand, {
      env: bootstrapEnv,
      stdio: "pipe",
    }),
  ).toThrow();
  execFileSync(process.execPath, [...bootstrapCommand, "--reissue"], {
    env: { ...bootstrapEnv, BOOTSTRAP_CONFIRM: "REISSUE_INITIAL_SUPER_ADMIN" },
    stdio: "pipe",
  });
  const renewed = await db.invitation.findUniqueOrThrow({
    where: { id: initial.invitations[0].id },
  });
  expect(renewed.tokenHash).not.toBe(initial.invitations[0].tokenHash);
  bootstrapVerified = true;
  passwordHash = await hashPassword(passphrase);
  await db.property.createMany({
    data: [
      { id: id.p1, name: "FICTIONAL TEST PROPERTY A", code: "TEST-A" },
      { id: id.p2, name: "FICTIONAL TEST PROPERTY B", code: "TEST-B" },
    ],
  });
  for (const [label, userId] of Object.entries(id).filter(([key]) =>
    [
      "admin",
      "tenant",
      "otherTenant",
      "partner",
      "corporate",
      "superAdmin",
    ].includes(key),
  )) {
    await db.user.create({
      data: {
        id: userId,
        name: `FICTIONAL TEST ${label}`,
        email: `${label.toLowerCase()}@example.invalid`,
        emailVerified: true,
        status: "ENABLED",
        internalRole:
          label === "admin"
            ? "PROPERTY_ADMIN"
            : label === "superAdmin"
              ? "SUPER_ADMIN"
              : "NONE",
        accounts: {
          create: {
            accountId: userId,
            providerId: "credential",
            password: passwordHash,
          },
        },
      },
    });
  }
  await db.propertyAdminAssignment.create({
    data: { userId: id.admin, propertyId: id.p1 },
  });
  await db.tenantProfile.createMany({
    data: [
      { id: id.t1, userId: id.tenant, phone: "+910000000001" },
      { id: id.t2, userId: id.otherTenant },
    ],
  });
  await db.tenancy.createMany({
    data: [
      { id: id.stay1, tenantId: id.t1, propertyId: id.p1 },
      { id: id.stay2, tenantId: id.t2, propertyId: id.p2 },
    ],
  });
  await db.partnerOrganization.create({
    data: {
      legalName: "FICTIONAL TEST PARTNER",
      memberships: { create: { userId: id.partner, role: "OWNER" } },
    },
  });
  await db.corporateAccount.create({
    data: {
      id: id.company,
      legalName: "FICTIONAL TEST COMPANY",
      memberships: { create: { userId: id.corporate, role: "FINANCE" } },
    },
  });
});
beforeEach(() => {
  requestContext.headers = new Headers();
});
afterAll(async () => {
  await getDb().$disconnect();
});

describe("database-backed authorization", () => {
  it("bootstrap CLI creates no password, refuses duplicate creation, and can rotate an unactivated invitation", () => {
    expect(bootstrapVerified).toBe(true);
  });
  it("server repository rejects unauthenticated execution without any UI", async () => {
    await expect(listAssignedTenancies()).rejects.toMatchObject({
      status: 401,
    });
  });
  it("admin list and resource lookup are restricted to one assigned property", async () => {
    await authenticate(id.admin);
    const stays = await listAssignedTenancies();
    expect(stays.map((stay) => stay.id)).toEqual([id.stay1]);
    expect((await getAssignedTenancy(id.stay1)).propertyId).toBe(id.p1);
    await expect(getAssignedTenancy(id.stay2)).rejects.toMatchObject({
      status: 404,
    });
  });
  it("tenant cannot retrieve another tenant's stay or invoke admin repository", async () => {
    await authenticate(id.tenant);
    expect((await getOwnTenancy(id.stay1)).id).toBe(id.stay1);
    await expect(getOwnTenancy(id.stay2)).rejects.toMatchObject({
      status: 404,
    });
    await expect(listAssignedTenancies()).rejects.toMatchObject({
      status: 403,
    });
  });
  it("partner cannot invoke internal admin repository", async () => {
    await authenticate(id.partner);
    await expect(listAssignedTenancies()).rejects.toMatchObject({
      status: 403,
    });
  });
  it("cannot override the admin property through invitation input", async () => {
    await authenticate(id.admin);
    await expect(
      inviteTenant({
        name: "FICTIONAL MALICIOUS INPUT",
        email: "bad@example.invalid",
        propertyId: id.p2,
      }),
    ).rejects.toThrow();
    expect(
      await getDb().user.count({ where: { email: "bad@example.invalid" } }),
    ).toBe(0);
  });
  it("routes website enquiries to assigned staff and audits authorized status changes", async () => {
    const db = getDb();
    await db.publicPropertyListing.createMany({
      data: [
        {
          slug: "lead-intake-property-a",
          propertyId: id.p1,
          listingStatus: "PUBLISHED",
        },
        {
          slug: "lead-intake-property-b",
          propertyId: id.p2,
          listingStatus: "PUBLISHED",
        },
      ],
    });
    const contact = {
      name: "Fictional Prospect",
      email: "Fictional.Prospect@example.invalid",
    };
    const message = {
      ...contact,
      slug: "lead-intake-property-a",
      key: randomUUID(),
      campaign: {
        source: "newsletter",
        medium: "email",
        name: "december openings",
      },
      availabilityEmailOptIn: true,
    };
    const post = (entry: string, payload: unknown) =>
      new Request(`${origin}/api/pg/enquiries${entry}`, {
        method: "POST",
        headers: { origin, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    expect((await enquire(post("", message))).status).toBe(201);
    expect((await enquire(post("", message))).status).toBe(201);
    expect(
      (
        await enquire(
          post("", {
            ...contact,
            slug: "lead-intake-property-b",
            key: randomUUID(),
          }),
        )
      ).status,
    ).toBe(201);
    const foreign = await db.propertyEnquiry.findFirstOrThrow({
      where: { propertyId: id.p2 },
    });

    await authenticate(id.admin);
    const [lead] = (await listEnquiries("admin", 1, "NEW")).enquiries;
    expect((await listEnquiries("admin", 1)).enquiries).toHaveLength(1);
    expect(lead).toMatchObject({
      propertyId: id.p1,
      email: contact.email.toLowerCase(),
      source: "WEBSITE",
      campaignSource: "newsletter",
      campaignMedium: "email",
      campaignName: "december openings",
      availabilityEmailOptInAt: expect.any(Date),
      isRepeat: false,
    });
    const change = {
      id: lead.id,
      workspace: "admin",
      expectedStatus: "NEW",
      status: "CONTACTED",
    };
    expect(
      (
        await changeEnquiryStatus(
          post("/status", { ...change, id: foreign.id }),
        )
      ).status,
    ).toBe(404);
    expect((await changeEnquiryStatus(post("/status", change))).status).toBe(
      200,
    );
    expect((await changeEnquiryStatus(post("/status", change))).status).toBe(
      200,
    );
    expect(
      (
        await changeEnquiryStatus(
          post("/status", { ...change, status: "CLOSED" }),
        )
      ).status,
    ).toBe(409);
    expect((await listEnquiries("admin", 1, "NEW")).enquiries).toEqual([]);
    const audit = await db.auditEvent.findMany({
      where: { subjectId: lead.id },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorId: id.admin,
      subjectType: "PropertyEnquiry",
      metadata: { enquiryStatus: "CONTACTED" },
    });

    await authenticate(id.tenant);
    expect(
      (
        await changeEnquiryStatus(
          post("/status", { ...change, workspace: "super-admin" }),
        )
      ).status,
    ).toBe(403);
    await authenticate(id.superAdmin);
    expect((await listEnquiries("super-admin", 1)).enquiries).toHaveLength(2);
  });
  it("accepts visit requests once and lets only scoped staff record an agreed time", async () => {
    const db = getDb();
    const listing = await db.publicPropertyListing.upsert({
      where: { propertyId: id.p1 },
      update: {},
      create: {
        slug: "guided-visit-test",
        listingStatus: "PUBLISHED",
        propertyId: id.p1,
      },
    });
    const otherListing = await db.publicPropertyListing.upsert({
      where: { propertyId: id.p2 },
      update: {},
      create: {
        slug: "guided-visit-test-other",
        listingStatus: "PUBLISHED",
        propertyId: id.p2,
      },
    });
    const timeZone = "Asia/Kolkata";
    const { today, firstVisit, lastVisit } = visitDates(timeZone);
    const preferred = {
      date: firstVisit,
      moveIn: lastVisit,
      window: "AFTERNOON",
    };
    const email = "visit@example.invalid";
    const request = {
      slug: listing.slug,
      name: "Fictional Visitor",
      email,
      key: randomUUID(),
      visit: preferred,
    };
    const post = (entry: string, payload: unknown) =>
      new Request(`${origin}/api/pg/${entry}`, {
        method: "POST",
        headers: {
          origin,
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.200",
        },
        body: JSON.stringify(payload),
      });
    vi.stubEnv("TRUSTED_PROXY_IP_HEADER", "x-forwarded-for");
    try {
      expect(
        (
          await enquire(
            post("enquiries", {
              ...request,
              visit: { ...preferred, date: today },
            }),
          )
        ).status,
      ).toBe(409);
      expect((await enquire(post("enquiries", request))).status).toBe(201);
      expect((await enquire(post("enquiries", request))).status).toBe(201);
      expect(
        (
          await enquire(
            post("enquiries", { ...request, slug: otherListing.slug }),
          )
        ).status,
      ).toBe(201);
      expect(await db.propertyEnquiry.count({ where: { email } })).toBe(2);
      const foreign = await db.propertyEnquiry.findFirstOrThrow({
        where: { propertyId: id.p2, email },
      });
      await authenticate(id.admin);
      const [visit] = (await listEnquiries("admin", 1, undefined, true))
        .enquiries;
      expect(visit).toMatchObject({
        visitPreferredDate: new Date(`${firstVisit}T00:00:00Z`),
        intendedMoveInDate: new Date(`${lastVisit}T00:00:00Z`),
        visitPreferredWindow: "AFTERNOON",
        visitStatus: "REQUESTED",
        visitScheduledFor: null,
      });
      const scheduledFor = localDateTimeToIso(`${firstVisit}T15:30`, timeZone);
      const change = {
        id: visit.id,
        workspace: "admin",
        expectedStatus: "REQUESTED",
        status: "CONFIRMED",
        scheduledFor,
      };
      const update = (value: unknown) =>
        changeVisitStatus(post("visits/status", value));
      expect((await update({ ...change, id: foreign.id })).status).toBe(404);
      expect(
        (await update({ ...change, scheduledFor: undefined })).status,
      ).toBe(409);
      expect((await update(change)).status).toBe(200);
      expect((await update(change)).status).toBe(200);
      expect((await update({ ...change, status: "DECLINED" })).status).toBe(
        409,
      );
      expect(
        await db.propertyEnquiry.findUnique({ where: { id: visit.id } }),
      ).toMatchObject({
        visitStatus: "CONFIRMED",
        visitScheduledFor: new Date(scheduledFor),
        status: "NEW",
      });
      expect(
        (
          await update({
            ...change,
            expectedStatus: "CONFIRMED",
            status: "CANCELLED",
          })
        ).status,
      ).toBe(200);
      expect(
        await db.auditEvent.findMany({
          where: { subjectId: visit.id },
          select: { action: true, metadata: true },
        }),
      ).toEqual(
        expect.arrayContaining([
          {
            action: "PROPERTY_VISIT_STATUS_CHANGED",
            metadata: { visitStatus: "CONFIRMED" },
          },
          {
            action: "PROPERTY_VISIT_STATUS_CHANGED",
            metadata: { visitStatus: "CANCELLED" },
          },
        ]),
      );
      expect(
        await db.auditEvent.count({ where: { subjectId: visit.id } }),
      ).toBe(2);
    } finally {
      vi.unstubAllEnvs();
      await db.propertyEnquiry.deleteMany({ where: { email } });
    }
  });
  it("super admin invites a property admin and the assigned admin invites a tenant without choosing passwords", async () => {
    await authenticate(id.superAdmin);
    const admin = await invitePropertyAdmin({
      name: "FICTIONAL INVITED ADMIN",
      email: "invited-admin@example.invalid",
      propertyId: id.p2,
    });
    const adminInvitation = await getDb().invitation.findUniqueOrThrow({
      where: { id: admin.invitationId },
      include: { user: { include: { assignment: true, accounts: true } } },
    });
    expect(adminInvitation.user.assignment?.propertyId).toBe(id.p2);
    expect(adminInvitation.user.accounts).toHaveLength(0);
    expect(adminInvitation.user.emailVerified).toBe(false);
    await authenticate(id.admin);
    const result = await inviteTenant({
      name: "FICTIONAL INVITED TENANT",
      email: "invited-tenant@example.invalid",
      phone: "+910000000003",
      expectedCheckIn: "2026-10-01",
      payerType: "SPLIT",
    });
    const invitation = await getDb().invitation.findUniqueOrThrow({
      where: { id: result.invitationId },
      include: { user: { include: { accounts: true } } },
    });
    expect(invitation.propertyId).toBe(id.p1);
    expect(invitation.user.accounts).toHaveLength(0);
    expect(invitation.user.emailVerified).toBe(false);
    await reissueInvitation(invitation.id);
    expect(
      (
        await getDb().invitation.findUniqueOrThrow({
          where: { id: invitation.id },
        })
      ).tokenHash,
    ).not.toBe(invitation.tokenHash);
    await expect(reissueInvitation(admin.invitationId)).rejects.toMatchObject({
      status: 404,
    });
  });
  it("corporate projection excludes tenant PII and is account scoped", async () => {
    const account = await getDb().billingAccount.create({
      data: { corporateAccountId: id.company },
    });
    await getDb().tenancyBillingResponsibility.create({
      data: {
        tenancyId: id.stay1,
        billingAccountId: account.id,
        monthlyAmountPaise: 1200000n,
        employeeReference: "FICTIONAL-EMP-1",
        validFrom: new Date("2026-09-01"),
      },
    });
    await authenticate(id.corporate);
    const rows = await getCorporateBillingResponsibilities(id.company);
    expect(rows).toHaveLength(1);
    expect(rows[0].monthlyAmountPaise).toBe("1200000");
    expect(JSON.stringify(rows)).not.toMatch(
      /phone|email|identity|tenantId|userId|password|token/,
    );
    await expect(
      getCorporateBillingResponsibilities(randomUUID()),
    ).rejects.toMatchObject({ status: 403 });
  });
});

describe("actual PostgreSQL constraints", () => {
  it("cannot assign a second property to the same admin", async () => {
    await expect(
      getDb().propertyAdminAssignment.create({
        data: { userId: id.admin, propertyId: id.p2 },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });
  it("cannot give a partner identity a property assignment", async () => {
    await expect(
      getDb().propertyAdminAssignment.create({
        data: { userId: id.partner, propertyId: id.p1 },
      }),
    ).rejects.toThrow();
  });
  it("requires exactly one billing owner and a positive allocation", async () => {
    await expect(getDb().billingAccount.create({ data: {} })).rejects.toThrow();
    await expect(
      getDb().billingAccount.create({
        data: { tenantId: id.t2, corporateAccountId: id.company },
      }),
    ).rejects.toThrow();
    const account = await getDb().billingAccount.create({
      data: { tenantId: id.t2 },
    });
    await expect(
      getDb().tenancyBillingResponsibility.create({
        data: {
          tenancyId: id.stay2,
          billingAccountId: account.id,
          monthlyAmountPaise: -1n,
          validFrom: new Date(),
        },
      }),
    ).rejects.toThrow();
    await expect(
      getDb().tenancyBillingResponsibility.create({
        data: {
          tenancyId: id.stay1,
          billingAccountId: account.id,
          monthlyAmountPaise: 10n,
          validFrom: new Date(),
        },
      }),
    ).rejects.toThrow();
  });
  it("rejects manual government assurance and long identity identifiers", async () => {
    await expect(
      getDb().identityVerification.create({
        data: {
          tenantId: id.t1,
          method: "MANUAL_DOCUMENT",
          assurance: "GOVERNMENT_BACKED",
        },
      }),
    ).rejects.toThrow();
    await expect(
      getDb().identityVerification.create({
        data: {
          tenantId: id.t1,
          method: "UIDAI_OFFLINE_EKYC",
          identifierLast4: "123456789012",
        },
      }),
    ).rejects.toThrow();
  });
  it("audit events cannot be edited or deleted", async () => {
    const event = await getDb().auditEvent.create({
      data: { action: "TEST", subjectType: "User", subjectId: id.admin },
    });
    await expect(
      getDb().auditEvent.update({
        where: { id: event.id },
        data: { action: "TAMPERED" },
      }),
    ).rejects.toThrow();
    await expect(
      getDb().auditEvent.delete({ where: { id: event.id } }),
    ).rejects.toThrow();
  });
});

describe("invitation and session security", () => {
  async function invitation(expiresAt = new Date(Date.now() + 3600000)) {
    const token = createToken();
    const user = await getDb().user.create({
      data: {
        name: "FICTIONAL ACTIVATION",
        email: `${randomUUID()}@example.invalid`,
        tenantProfile: {
          create: { tenancies: { create: { propertyId: id.p1 } } },
        },
      },
    });
    const row = await getDb().invitation.create({
      data: {
        kind: "TENANT",
        userId: user.id,
        issuerId: id.admin,
        propertyId: id.p1,
        email: user.email,
        tokenHash: hashToken(token),
        createdAt: new Date(Date.now() - 86400000),
        expiresAt,
      },
    });
    const settings = await getDb().propertyAdmissionSettings.upsert({
      where: { propertyId: id.p1 },
      update: {},
      create: {
        propertyId: id.p1,
        terms: "Fictional test PG terms. Keep common areas clean.",
        ownerName: "Fictional Owner",
        phone: "+919876543210",
      },
    });
    const stay = await getDb().tenancy.findFirstOrThrow({
      where: { tenant: { userId: user.id } },
    });
    const scans: Record<string, string> = {};
    for (const slot of ["photo", "signature", "aadhaar", "employment"]) {
      const document = await getDb().document.create({
        data: {
          propertyId: id.p1,
          tenancyId: stay.id,
          uploadedBy: user.id,
          provider: "TEST_FIXTURE",
          storageKey: randomUUID(),
          filename: `${slot}.png`,
          mediaType: "image/png",
          size: 1,
          sha256: "0".repeat(64),
          status: "AVAILABLE",
          scannedAt: new Date(),
          scanProvider: "RASTER_REENCODE",
          category:
            slot === "aadhaar"
              ? "TENANT_IDENTITY"
              : slot === "employment"
                ? "TENANT_EMPLOYMENT"
                : "TENANCY_AGREEMENT",
        },
      });
      scans[slot] = document.id;
    }
    const admission = {
      fullName: user.name,
      phone: "+919876543210",
      dateOfBirth: "2000-01-01",
      permanentAddress: "Fictional permanent address",
      previousAddress: "Fictional previous address",
      companyName: "Fictional Company",
      companyAddress: "Fictional office",
      companyPhone: "+911234567890",
      companyEmail: "office@example.invalid",
      designation: "Engineer",
      aadhaarNumber: "234567890123",
      photoId: scans.photo,
      signatureId: scans.signature,
      aadhaarPhotoId: scans.aadhaar,
      employmentPhotoId: scans.employment,
      termsRevision: settings.revision,
      agreed: true,
    };
    return { user, row, token, admission };
  }
  it("single-use activation is atomic under simultaneous submissions and verifies email only", async () => {
    const { user, token, admission } = await invitation();
    const results = await Promise.allSettled([
      activateInvitation({ token, password: passphrase, admission }),
      activateInvitation({ token, password: passphrase, admission }),
    ]);
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    const activated = await getDb().user.findUniqueOrThrow({
      where: { id: user.id },
      include: { tenantProfile: { include: { tenancies: true } } },
    });
    expect(activated.emailVerified).toBe(true);
    expect(activated.tenantProfile?.phoneVerifiedAt).toBeNull();
    expect(activated.tenantProfile?.tenancies[0].lifecycle).toBe(
      "PHONE_VERIFICATION_PENDING",
    );
    expect((await authenticate(user.id)).headers.get("set-cookie")).toContain(
      "HttpOnly",
    );
    await expect(
      activateInvitation({ token, password: passphrase }),
    ).rejects.toThrow();
  });
  it("keeps the invitation unconsumed and creates no credential when tenant admission is missing", async () => {
    const { user, row, token } = await invitation();
    await expect(
      activateInvitation({ token, password: passphrase }),
    ).rejects.toThrow();
    expect(
      (await getDb().invitation.findUniqueOrThrow({ where: { id: row.id } }))
        .consumedAt,
    ).toBeNull();
    expect(
      (await getDb().user.findUniqueOrThrow({ where: { id: user.id } })).status,
    ).toBe("INVITED");
    expect(await getDb().account.count({ where: { userId: user.id } })).toBe(0);
  });
  it("expired tokens cannot activate and changed emails revoke outstanding tokens", async () => {
    const expired = await invitation(new Date(Date.now() - 1000));
    await expect(
      activateInvitation({ token: expired.token, password: passphrase }),
    ).rejects.toThrow();
    const fresh = await invitation();
    await getDb().user.update({
      where: { id: fresh.user.id },
      data: { email: `${randomUUID()}@example.invalid`, emailVerified: true },
    });
    expect(
      (await getDb().user.findUniqueOrThrow({ where: { id: fresh.user.id } }))
        .emailVerified,
    ).toBe(false);
    await expect(
      activateInvitation({ token: fresh.token, password: passphrase }),
    ).rejects.toThrow();
  });
  it("suspension invalidates persisted sessions and rejects the previous cookie", async () => {
    await authenticate(id.otherTenant);
    expect(
      await getDb().session.count({ where: { userId: id.otherTenant } }),
    ).toBeGreaterThan(0);
    await getDb().user.update({
      where: { id: id.otherTenant },
      data: { status: "SUSPENDED" },
    });
    expect(
      await getDb().session.count({ where: { userId: id.otherTenant } }),
    ).toBe(0);
    await expect(getOwnTenancy(id.stay2)).rejects.toMatchObject({
      status: 401,
    });
  });
  it("shared limiter admits only the configured number under concurrency", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () =>
        consumeLimit("TEST-CONCURRENT", "fictional", 3, 60),
      ),
    );
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(3);
  });
  it("public signups are absent even at the auth handler", async () => {
    const response = await publicAuthPost(
      new Request(`${origin}/api/auth/sign-up/email`, { method: "POST" }),
      { params: Promise.resolve({ all: ["sign-up", "email"] }) },
    );
    expect(response.status).toBe(404);
    const direct = await getAuth().handler(
      new Request(`${origin}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "forbidden@example.invalid",
          password: passphrase,
          name: "FICTIONAL",
        }),
      }),
    );
    expect(direct.ok).toBe(false);
  });
  it("login errors are generic and success omits session token JSON", async () => {
    const request = (email: string) =>
      new Request(`${origin}/api/auth/sign-in/email`, {
        method: "POST",
        headers: {
          origin,
          "Content-Type": "application/json",
          "x-forwarded-for": `198.51.100.${clientNumber++}`,
        },
        body: JSON.stringify({ email, password: passphrase }),
      });
    const context = { params: Promise.resolve({ all: ["sign-in", "email"] }) };
    const missing = await publicAuthPost(
      request("missing@example.invalid"),
      context,
    );
    const suspended = await publicAuthPost(
      request("othertenant@example.invalid"),
      context,
    );
    expect(await missing.json()).toEqual(await suspended.json());
    const response = await publicAuthPost(
      request("tenant@example.invalid"),
      context,
    );
    expect(await response.json()).toEqual({ ok: true });
    expect(response.headers.get("set-cookie")).toContain("HttpOnly");
  });
  it("activation rejects cross-origin requests before processing a token", async () => {
    const response = await activatePost(
      new Request(`${origin}/api/invitations/activate`, {
        method: "POST",
        headers: {
          origin: "https://attacker.invalid",
          "Content-Type": "application/json",
        },
        body: "{}",
      }),
    );
    expect(response.status).toBe(403);
  });
});
