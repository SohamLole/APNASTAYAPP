import "dotenv/config";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { getDb } from "@/database/client";
import { publicFixtureDb } from "../helpers/public-listings";
import { seedDevelopmentFixtures } from "@/server/services/development/fixtures";
import { runAdminOperation as op } from "@/server/services/administration/property-operations";
import { inviteTenant, reissueInvitation } from "@/server/auth/invitations";
import {
  getAdminInventory,
  getAdminTenant,
  getAdminTenants,
  getAdminBookings,
} from "@/server/repositories/admin";
import { POST as login } from "@/app/api/auth/[...all]/route";
import { POST as operationPost } from "@/app/api/admin/operations/route";
import { businessToday, dateValue } from "@/domain/admin/domain";
import * as guards from "@/server/authorization/guards";
const context = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => context.headers }));
let db: ReturnType<typeof publicFixtureDb>,
  propertyId: string,
  actorId: string,
  foreign: Awaited<ReturnType<typeof setupInventory>>;
const today = businessToday();
let client = 20;
async function authenticate(alias = "2") {
  const response = await login(
    new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "content-type": "application/json",
        "x-real-ip": `198.51.100.${client}`,
        "x-forwarded-for": `198.51.100.${client++}`,
      },
      body: JSON.stringify({ email: alias, password: alias }),
    }),
    { params: Promise.resolve({ all: ["sign-in", "email"] }) },
  );
  expect(response.status).toBe(200);
  context.headers = new Headers({
    cookie: response.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  });
}
async function setupInventory(p = propertyId) {
  const suffix = randomUUID();
  const building = await db.building.create({
    data: { propertyId: p, code: suffix, name: "FICTIONAL test building" },
  });
  const floor = await db.floor.create({
    data: { buildingId: building.id, number: 1, name: "Test floor" },
  });
  const type = await db.roomType.create({
    data: {
      propertyId: p,
      slug: suffix,
      name: "Test double",
      sharingCapacity: 2,
    },
  });
  const room = await db.room.create({
    data: {
      floorId: floor.id,
      roomTypeId: type.id,
      capacity: 2,
      name: "T01",
      beds: {
        create: [
          { bedCode: "A", status: "VACANT" },
          { bedCode: "B", status: "MAINTENANCE" },
        ],
      },
    },
    include: { beds: { orderBy: { bedCode: "asc" } } },
  });
  return {
    building,
    floor,
    type,
    room,
    bed: room.beds[0],
    blocked: room.beds[1],
  };
}
async function stay(p = propertyId, enabled = true) {
  const user = await db.user.create({
    data: {
      name: `FICTIONAL Resident ${randomUUID().slice(0, 8)}`,
      email: `${randomUUID()}@example.invalid`,
      status: enabled ? "ENABLED" : "INVITED",
      emailVerified: enabled,
      tenantProfile: {
        create: {
          tenancies: {
            create: { propertyId: p, lifecycle: "IDENTITY_PENDING" },
          },
        },
      },
    },
    include: { tenantProfile: { include: { tenancies: true } } },
  });
  return {
    user,
    tenantId: user.tenantProfile!.id,
    id: user.tenantProfile!.tenancies[0].id,
  };
}
async function booking(
  inventory: Awaited<ReturnType<typeof setupInventory>>,
  bedId: string | null = inventory.bed.id,
  enabled = true,
) {
  const resident = await stay(propertyId, enabled);
  const record = await op({
    action: "booking.create",
    tenancyId: resident.id,
    roomTypeId: inventory.type.id,
    bedId,
    plannedCheckIn: today,
    expectedCheckoutDate: null,
  });
  return { ...record, resident };
}
beforeAll(async () => {
  db = publicFixtureDb();
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.APP_URL = "http://localhost:3000";
  process.env.EMAIL_PROVIDER = "development";
  process.env.APNASTAY_DEV_LOGIN_ENABLED = "true";
  process.env.TRUSTED_PROXY_IP_HEADER = "x-real-ip";
  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    { env: process.env, stdio: "pipe" },
  );
  await db.$executeRawUnsafe(
    'TRUNCATE "User", "Property", "PartnerOrganization", "CorporateAccount", "AuditEvent", "RateLimitBucket" CASCADE',
  );
  await seedDevelopmentFixtures(db);
  const assignment = await db.propertyAdminAssignment.findFirstOrThrow({
    where: { user: { email: "dev-2@example.invalid" } },
  });
  propertyId = assignment.propertyId;
  actorId = assignment.userId;
  const other = await db.property.create({
    data: { name: "FICTIONAL OTHER PROPERTY", code: randomUUID() },
  });
  foreign = await setupInventory(other.id);
  await authenticate();
});
afterAll(async () => {
  if (db) {
    await db.$executeRawUnsafe(
      'TRUNCATE "User", "Property", "PartnerOrganization", "CorporateAccount", "AuditEvent", "RateLimitBucket" CASCADE',
    );
    await db.$disconnect();
  }
  await getDb().$disconnect();
});
it("derives fixture occupancy from two real assignments and two confirmed bookings", async () => {
  const inventory = await getAdminInventory();
  expect(inventory.summary).toMatchObject({
    total: 10,
    OCCUPIED: 2,
    VACANT: 4,
    RESERVED: 2,
    MAINTENANCE: 1,
    UNAVAILABLE: 1,
    operational: 8,
    percent: 25,
  });
  expect(JSON.stringify(inventory)).not.toMatch(
    /email|phone|tokenHash|identifierLast4|providerReference/,
  );
  expect(inventory.buildings.map((b) => b.id)).not.toContain(
    foreign.building.id,
  );
});
it.each(["1", "3", "4", "5"])(
  "rejects alias %s from Admin reads and mutations",
  async (alias) => {
    await authenticate(alias);
    await expect(getAdminInventory()).rejects.toMatchObject({ status: 403 });
    await expect(
      op({
        action: "building.save",
        name: "No",
        code: "No",
        status: "ACTIVE",
        sortOrder: 0,
      }),
    ).rejects.toMatchObject({ status: 403 });
    await authenticate();
  },
);
it("keeps all physical layout mutations owner-controlled", async () => {
  const own = await setupInventory();
  const operations = [
    {
      action: "building.save",
      id: foreign.building.id,
      name: "No",
      code: "No",
      status: "ACTIVE",
      sortOrder: 0,
    },
    {
      action: "floor.save",
      buildingId: foreign.building.id,
      name: "No",
      number: 2,
      sortOrder: 0,
      status: "ACTIVE",
    },
    {
      action: "floor.save",
      id: foreign.floor.id,
      buildingId: own.building.id,
      name: "No",
      number: 2,
      sortOrder: 0,
      status: "ACTIVE",
    },
    ...[
      { id: foreign.room.id, floorId: own.floor.id, roomTypeId: own.type.id },
      { floorId: foreign.floor.id, roomTypeId: own.type.id },
      { floorId: own.floor.id, roomTypeId: foreign.type.id },
    ].map((ids) => ({
      action: "room.save",
      ...ids,
      name: "No",
      capacity: 2,
      status: "ACTIVE",
      isPublic: false,
      monthlyRent: null,
      deposit: null,
      amenityIds: [],
    })),
    {
      action: "bed.save",
      id: foreign.bed.id,
      roomId: own.room.id,
      bedCode: "No",
      status: "VACANT",
      sortOrder: 0,
    },
    {
      action: "bed.save",
      roomId: foreign.room.id,
      bedCode: "No",
      status: "VACANT",
      sortOrder: 0,
    },
  ];
  for (const input of operations)
    await expect(op(input)).rejects.toThrow(/controls this PG's building/);
});
it("rejects foreign tenant, booking, assignment and checkout IDs", async () => {
  const otherStay = await stay(foreign.building.propertyId);
  const foreignBooking = await db.booking.create({
    data: {
      propertyId: foreign.building.propertyId,
      tenancyId: otherStay.id,
      roomTypeId: foreign.type.id,
      plannedCheckIn: dateValue(today),
      createdBy: actorId,
    },
  });
  const own = await setupInventory(),
    ownBooking = await booking(own);
  await expect(getAdminTenant(otherStay.tenantId)).rejects.toMatchObject({
    status: 404,
  });
  expect((await getAdminTenants({ q: otherStay.user.email })).count).toBe(0);
  for (const input of [
    {
      action: "booking.create",
      tenancyId: otherStay.id,
      roomTypeId: own.type.id,
      bedId: null,
      plannedCheckIn: today,
      expectedCheckoutDate: null,
    },
    { action: "booking.assign", id: ownBooking.id, bedId: foreign.bed.id },
    { action: "booking.assign", id: foreignBooking.id, bedId: own.bed.id },
    { action: "booking.checkin", id: foreignBooking.id, date: today },
    {
      action: "booking.transition",
      id: foreignBooking.id,
      status: "CONFIRMED",
    },
    { action: "tenancy.checkout", id: otherStay.id, date: today },
  ])
    await expect(op(input)).rejects.toMatchObject({ status: 404 });
  expect((await getAdminBookings()).rows.map((b) => b.id)).not.toContain(
    foreignBooking.id,
  );
});
it("handles full invite, duplicate identities, cancellation and resend without returning raw tokens", async () => {
  const email = `${randomUUID()}@example.invalid`;
  const result = await inviteTenant({
    name: "FICTIONAL Invitation",
    email,
    expectedCheckIn: today,
  });
  expect(Object.keys(result)).toEqual(["invitationId"]);
  const row = await db.invitation.findUniqueOrThrow({
    where: { id: result.invitationId },
  });
  expect(row.propertyId).toBe(propertyId);
  expect(row.tokenHash).toMatch(/^[a-f0-9]{64}$/);
  await expect(inviteTenant({ name: "Duplicate", email })).rejects.toThrow(
    /existing stay/,
  );
  await expect(
    inviteTenant({ name: "Incompatible", email: "dev-1@example.invalid" }),
  ).rejects.toThrow(/contact APNASTAY support/);
  await expect(
    inviteTenant({
      name: "Tampered",
      email: `${randomUUID()}@example.invalid`,
      propertyId: foreign.building.propertyId,
    }),
  ).rejects.toThrow();
  await expect(
    inviteTenant({
      name: "Tampered",
      email: `${randomUUID()}@example.invalid`,
      bedId: foreign.bed.id,
    }),
  ).rejects.toThrow();
  await op({ action: "invitation.cancel", id: row.id });
  await reissueInvitation(row.id);
  const fresh = await db.invitation.findUniqueOrThrow({
    where: { id: row.id },
  });
  expect(fresh.revokedAt).toBeNull();
  expect(fresh.tokenHash).not.toBe(row.tokenHash);
  const audit = await db.auditEvent.findMany({ where: { subjectId: row.id } });
  expect(audit.map((a) => a.action)).toEqual(
    expect.arrayContaining([
      "TENANT_INVITED",
      "INVITATION_CANCELLED",
      "INVITATION_REISSUED",
    ]),
  );
  expect(JSON.stringify(audit)).not.toContain(row.tokenHash);
});
it("protects owner-controlled inventory and occupancy history", async () => {
  const own = await setupInventory(),
    b = await booking(own);
  await op({ action: "booking.transition", id: b.id, status: "CONFIRMED" });
  await op({ action: "booking.checkin", id: b.id, date: today });
  await expect(
    op({
      action: "room.save",
      id: own.room.id,
      floorId: own.floor.id,
      roomTypeId: own.type.id,
      name: "T01",
      capacity: 1,
      status: "ACTIVE",
      isPublic: false,
      monthlyRent: "1234.56",
      deposit: "0",
      amenityIds: [],
    }),
  ).rejects.toThrow(/controls this PG's building/);
  await expect(
    op({
      action: "building.save",
      id: own.building.id,
      name: "Test",
      code: own.building.code,
      status: "INACTIVE",
      sortOrder: 0,
    }),
  ).rejects.toThrow(/controls this PG's building/);
  await expect(
    op({
      action: "bed.save",
      id: own.bed.id,
      roomId: own.room.id,
      bedCode: "A",
      status: "MAINTENANCE",
      sortOrder: 0,
    }),
  ).rejects.toThrow(/controls this PG's building/);
  expect(
    (
      await db.bedAvailability.findUniqueOrThrow({
        where: { bedId: own.bed.id },
      })
    ).state,
  ).toBe("OCCUPIED");
  await expect(db.bed.delete({ where: { id: own.bed.id } })).rejects.toThrow();
  await expect(
    db.room.delete({ where: { id: own.room.id } }),
  ).rejects.toThrow();
  await expect(
    db.bed.update({ where: { id: own.bed.id }, data: { status: "OCCUPIED" } }),
  ).rejects.toThrow();
  await op({ action: "tenancy.checkout", id: b.resident.id, date: today });
  await expect(
    op({ action: "tenancy.checkout", id: b.resident.id, date: today }),
  ).rejects.toThrow(/already have ended/);
  expect(
    (
      await db.bedAvailability.findUniqueOrThrow({
        where: { bedId: own.bed.id },
      })
    ).state,
  ).toBe("VACANT");
  expect(
    await db.bedAssignment.count({
      where: { tenancyId: b.resident.id, endsOn: dateValue(today) },
    }),
  ).toBe(1);
  expect(
    (await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status,
  ).toBe("CHECKED_OUT");
  await expect(
    op({ action: "booking.checkin", id: b.id, date: today }),
  ).rejects.toThrow();
  const audit = await db.auditEvent.findMany({
    where: { subjectId: b.resident.id },
  });
  expect(audit.map((a) => a.action)).toEqual([
    "TENANT_CHECKED_IN",
    "TENANT_CHECKED_OUT",
  ]);
});
it("revalidates readiness, unavailable beds, dates and cancelled transitions", async () => {
  const own = await setupInventory(),
    b = await booking(own, null, false);
  await expect(
    op({ action: "booking.checkin", id: b.id, date: today }),
  ).rejects.toThrow(/Confirm this booking/);
  await expect(
    op({ action: "booking.assign", id: b.id, bedId: own.blocked.id }),
  ).rejects.toThrow(/unavailable/);
  await op({ action: "booking.transition", id: b.id, status: "CONFIRMED" });
  await expect(
    op({ action: "booking.checkin", id: b.id, date: today, bedId: own.bed.id }),
  ).rejects.toThrow(/activate/);
  await op({ action: "booking.transition", id: b.id, status: "CANCELLED" });
  await expect(
    op({ action: "booking.checkin", id: b.id, date: today, bedId: own.bed.id }),
  ).rejects.toThrow();
  await expect(
    db.booking.update({ where: { id: b.id }, data: { status: "CHECKED_IN" } }),
  ).rejects.toThrow();
});
it("only one concurrent Admin reservation for the same bed succeeds", async () => {
  const own = await setupInventory(),
    a = await booking(own),
    b = await booking(own);
  const results = await Promise.allSettled(
    [a, b].map((b) =>
      op({ action: "booking.transition", id: b.id, status: "CONFIRMED" }),
    ),
  );
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(
    await db.booking.count({
      where: { bedId: own.bed.id, status: "CONFIRMED" },
    }),
  ).toBe(1);
  const loser = results[0].status === "rejected" ? a : b;
  await expect(
    op({
      action: "booking.checkin",
      id: loser.id,
      bedId: own.bed.id,
      date: today,
    }),
  ).rejects.toThrow();
});
it("only one concurrent check-in can assign the same bed", async () => {
  const own = await setupInventory(),
    a = await booking(own, null),
    b = await booking(own, null);
  for (const row of [a, b])
    await op({ action: "booking.transition", id: row.id, status: "CONFIRMED" });
  const results = await Promise.allSettled(
    [a, b].map((b) =>
      op({
        action: "booking.checkin",
        id: b.id,
        bedId: own.bed.id,
        date: today,
      }),
    ),
  );
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(
    await db.bedAssignment.count({
      where: { bedId: own.bed.id, endsOn: null },
    }),
  ).toBe(1);
  const losing = results[0].status === "rejected" ? a : b;
  expect(
    (await db.tenancy.findUniqueOrThrow({ where: { id: losing.resident.id } }))
      .startedAt,
  ).toBeNull();
});
it.each(["MAINTENANCE", "UNAVAILABLE"])(
  "serializes check-in against %s changes",
  async (status) => {
    const own = await setupInventory(),
      b = await booking(own, null);
    await op({ action: "booking.transition", id: b.id, status: "CONFIRMED" });
    const results = await Promise.allSettled([
      op({
        action: "booking.checkin",
        id: b.id,
        bedId: own.bed.id,
        date: today,
      }),
      op({
        action: "bed.save",
        id: own.bed.id,
        roomId: own.room.id,
        bedCode: "A",
        status,
        sortOrder: 0,
      }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const current = await db.bedAvailability.findUniqueOrThrow({
      where: { bedId: own.bed.id },
    });
    expect(["OCCUPIED", status]).toContain(current.state);
  },
);
it("rolls back booking, tenancy and assignment if the audit insert fails", async () => {
  const own = await setupInventory(),
    b = await booking(own);
  await op({ action: "booking.transition", id: b.id, status: "CONFIRMED" });
  // Fixed test trigger in the guarded disposable database, removed in finally.
  await db.$executeRawUnsafe(
    `CREATE FUNCTION test_reject_checkin_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action = 'TENANT_CHECKED_IN' THEN RAISE EXCEPTION 'test rollback'; END IF; RETURN NEW; END; $$`,
  );
  await db.$executeRawUnsafe(
    'CREATE TRIGGER test_reject_checkin_audit BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION test_reject_checkin_audit()',
  );
  try {
    await expect(
      op({ action: "booking.checkin", id: b.id, date: today }),
    ).rejects.toThrow();
  } finally {
    await db.$executeRawUnsafe(
      'DROP TRIGGER test_reject_checkin_audit ON "AuditEvent"',
    );
    await db.$executeRawUnsafe("DROP FUNCTION test_reject_checkin_audit()");
  }
  expect(
    (await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status,
  ).toBe("CONFIRMED");
  expect(
    (await db.tenancy.findUniqueOrThrow({ where: { id: b.resident.id } }))
      .startedAt,
  ).toBeNull();
  expect(
    await db.bedAssignment.count({ where: { tenancyId: b.resident.id } }),
  ).toBe(0);
});
it("keeps HTTP operations same-origin, private, validated and safe", async () => {
  const foreignOrigin = await operationPost(
    new Request("http://localhost:3000/api/admin/operations", {
      method: "POST",
      headers: { origin: "https://attacker.invalid" },
    }),
  );
  expect(foreignOrigin.status).toBe(403);
  const response = await operationPost(
    new Request("http://localhost:3000/api/admin/operations", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        action: "booking.checkin",
        id: randomUUID(),
        date: today,
        propertyId: foreign.building.propertyId,
      }),
    }),
  );
  expect(response.status).toBe(400);
  expect(response.headers.get("cache-control")).toBe("no-store");
});

it("rejects room pricing changes from Property Admins", async () => {
  const own = await setupInventory();
  const input = {
    action: "room.save",
    id: own.room.id,
    floorId: own.floor.id,
    roomTypeId: own.type.id,
    name: "T01",
    capacity: 2,
    status: "ACTIVE",
    isPublic: false,
    monthlyRent: "12345.67",
    deposit: "0",
    amenityIds: [],
  };
  await expect(op(input)).rejects.toThrow(/controls this PG's building/);
  await expect(op({ ...input, monthlyRent: 12345.67 })).rejects.toThrow();
  await expect(op({ ...input, capacity: -1 })).rejects.toThrow();
  await expect(op({ ...input, amenityIds: [randomUUID()] })).rejects.toThrow(
    /controls this PG's building/,
  );
});

it("rejects cross-property bed selection during create and check-in and reserved-by-other check-ins", async () => {
  const own = await setupInventory(),
    resident = await stay();
  await expect(
    op({
      action: "booking.create",
      tenancyId: resident.id,
      roomTypeId: own.type.id,
      bedId: foreign.bed.id,
      plannedCheckIn: today,
      expectedCheckoutDate: null,
    }),
  ).rejects.toMatchObject({ status: 404 });
  const a = await booking(own),
    b = await booking(own, null);
  for (const row of [a, b])
    await op({ action: "booking.transition", id: row.id, status: "CONFIRMED" });
  await expect(
    op({
      action: "booking.checkin",
      id: b.id,
      bedId: foreign.bed.id,
      date: today,
    }),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    op({ action: "booking.checkin", id: b.id, bedId: own.bed.id, date: today }),
  ).rejects.toThrow(/reserved by another/);
});

it("enforces one current stay per resident and checkout date integrity", async () => {
  const own = await setupInventory(),
    b = await booking(own);
  await op({ action: "booking.transition", id: b.id, status: "CONFIRMED" });
  await op({ action: "booking.checkin", id: b.id, date: today });
  await expect(
    db.tenancy.create({
      data: {
        tenantId: b.resident.tenantId,
        propertyId: foreign.building.propertyId,
        startedAt: new Date(),
      },
    }),
  ).rejects.toThrow();
  const yesterday = new Date(dateValue(today).getTime() - 86400000)
    .toISOString()
    .slice(0, 10);
  await expect(
    op({ action: "tenancy.checkout", id: b.resident.id, date: yesterday }),
  ).rejects.toThrow(/between check-in and today/);
  const assignment = await db.bedAssignment.findFirstOrThrow({
    where: { tenancyId: b.resident.id },
  });
  await expect(
    db.bedAssignment.update({
      where: { id: assignment.id },
      data: { bedId: foreign.bed.id },
    }),
  ).rejects.toThrow();
  await op({ action: "tenancy.checkout", id: b.resident.id, date: today });
  await expect(
    db.bedAssignment.update({
      where: { id: assignment.id },
      data: { endsOn: null },
    }),
  ).rejects.toThrow();
});

it("expired and cancelled bookings release their hold without erasing history", async () => {
  for (const status of ["EXPIRED", "CANCELLED"] as const) {
    const own = await setupInventory(),
      b = await booking(own);
    await op({ action: "booking.transition", id: b.id, status: "CONFIRMED" });
    await op({ action: "booking.transition", id: b.id, status });
    expect(
      (
        await db.bedAvailability.findUniqueOrThrow({
          where: { bedId: own.bed.id },
        })
      ).state,
    ).toBe("VACANT");
    expect(
      (await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status,
    ).toBe(status);
    await expect(
      op({ action: "booking.transition", id: b.id, status: "CONFIRMED" }),
    ).rejects.toThrow(/cannot move/);
  }
});

it("rejects resend if the Admin is reassigned between invitation lookup and its transaction", async () => {
  const result = await inviteTenant({
    name: "FICTIONAL Reassignment",
    email: `${randomUUID()}@example.invalid`,
  });
  const before = await db.invitation.findUniqueOrThrow({
    where: { id: result.invitationId },
  });
  const original = guards.requirePropertyAdmin;
  let calls = 0;
  // Use real sessions, grants and PostgreSQL; the hook schedules an actual reassignment
  // at the precise boundary between the earlier check and the transaction's fresh guard.
  const spy = vi
    .spyOn(guards, "requirePropertyAdmin")
    .mockImplementation(async () => {
      const scope = await original();
      if (++calls === 2)
        await db.propertyAdminAssignment.update({
          where: { userId: actorId },
          data: { propertyId: foreign.building.propertyId },
        });
      return scope;
    });
  try {
    await expect(reissueInvitation(result.invitationId)).rejects.toMatchObject({
      status: 401,
    });
    // The foundation's assignment trigger also invalidates the old session.
    expect(
      (
        await db.propertyAdminAssignment.findUniqueOrThrow({
          where: { userId: actorId },
        })
      ).propertyId,
    ).toBe(foreign.building.propertyId);
  } finally {
    spy.mockRestore();
    await db.propertyAdminAssignment.update({
      where: { userId: actorId },
      data: { propertyId },
    });
  }
  expect(
    (
      await db.invitation.findUniqueOrThrow({
        where: { id: result.invitationId },
      })
    ).tokenHash,
  ).toBe(before.tokenHash);
});
