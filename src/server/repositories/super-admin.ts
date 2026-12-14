import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/database/client";
import { requireSuperAdmin } from "@/server/authorization/guards";
import { AccessError } from "@/server/security/errors";
import {
  date,
  financialPeriod,
  shiftDays,
  todayIn,
  type Period,
} from "@/domain/billing/domain";
import { percentage } from "@/shared/money";
import { getEnv } from "@/server/config/env";
import { identityAvailability } from "@/server/identity/configuration";

export type SearchParams = Record<string, string | string[] | undefined>;

const productionProperty =
  process.env.NODE_ENV === "production" ? { isDevelopmentFixture: false } : {};

function text(input: string | string[] | undefined, max = 120) {
  return typeof input === "string"
    ? input
        .normalize("NFKC")
        .replace(/[\u0000-\u001f]/g, "")
        .trim()
        .slice(0, max)
    : "";
}

function page(input: string | string[] | undefined) {
  return z.coerce.number().int().min(1).max(10000).catch(1).parse(input);
}

export async function superAdminPeriod(input: SearchParams = {}) {
  await requireSuperAdmin();
  const today = todayIn(getEnv().APP_TIMEZONE);
  let period: Period;
  let periodError: string | null = null;
  try {
    period = financialPeriod(input, today);
  } catch {
    period = financialPeriod({}, today);
    periodError =
      "Choose valid dates spanning 1 to 366 days. This month is shown instead.";
  }
  return { today, period, periodError };
}

export type PropertyPerformance = {
  id: string;
  name: string;
  code: string;
  status: "ACTIVE" | "INACTIVE";
  locality: string | null;
  city: string | null;
  admins: string[];
  buildings: number;
  rooms: number;
  beds: number;
  operationalBeds: number;
  occupiedBeds: number;
  vacantBeds: number;
  reservedBeds: number;
  activeTenants: number;
  upcomingCheckIns: number;
  upcomingCheckOuts: number;
  rentBilled: bigint;
  rentCollected: bigint;
  rentCash: bigint;
  outstandingRent: bigint;
  otherIncome: bigint;
  expenses: bigint;
  salaryExpense: bigint;
  securityDepositsHeld: bigint;
  unallocatedPayments: bigint;
  overdueBills: number;
  billsPayable: bigint;
  openMaintenance: number;
  urgentMaintenance: number;
  openComplaints: number;
  highPriorityComplaints: number;
  netOperatingResult: bigint;
  collectionRate: string | null;
  expenseRatio: string | null;
  occupancyPercent: string | null;
};

type PerformanceRow = Omit<
  PropertyPerformance,
  | "netOperatingResult"
  | "collectionRate"
  | "expenseRatio"
  | "occupancyPercent"
  | "admins"
> & { admins: string[] | null };

async function performanceRows(
  period: Period,
  options: {
    q?: string;
    status?: string;
    propertyId?: string;
    take?: number;
    skip?: number;
  } = {},
) {
  const start = date(period.start);
  const end = date(period.end);
  const today = date(todayIn(getEnv().APP_TIMEZONE));
  const nextWeek = date(shiftDays(today.toISOString().slice(0, 10), 7));
  const q = options.q ?? "";
  const status = options.status ?? "all";
  const includeFixtures = process.env.NODE_ENV !== "production";
  const propertyId = options.propertyId ?? null;
  const rows = await getDb().$queryRaw<PerformanceRow[]>(Prisma.sql`
    WITH owned AS (
      SELECT p.id, p.name, p.code, p.status, p.locality, p.city
      FROM "Property" p
      WHERE p."ownershipType" = 'APNASTAY'
        AND (${includeFixtures}::boolean OR p."isDevelopmentFixture" = false)
        AND (${propertyId}::text IS NULL OR p.id = ${propertyId})
        AND (${status} = 'all' OR p.status::text = ${status})
        AND (${q} = '' OR p.name ILIKE ${`%${q}%`} OR p.code ILIKE ${`%${q}%`} OR COALESCE(p.locality, '') ILIKE ${`%${q}%`} OR COALESCE(p.city, '') ILIKE ${`%${q}%`})
    ),
    admin_stats AS (
      SELECT a."propertyId", array_agg(u.name ORDER BY u.name) AS admins
      FROM "PropertyAdminAssignment" a JOIN "User" u ON u.id = a."userId"
      JOIN owned o ON o.id = a."propertyId"
      GROUP BY a."propertyId"
    ),
    inventory AS (
      SELECT b."propertyId",
        count(*)::int AS beds,
        count(*) FILTER (WHERE b.state IN ('OCCUPIED','VACANT','RESERVED'))::int AS "operationalBeds",
        count(*) FILTER (WHERE b.state = 'OCCUPIED')::int AS "occupiedBeds",
        count(*) FILTER (WHERE b.state = 'VACANT')::int AS "vacantBeds",
        count(*) FILTER (WHERE b.state = 'RESERVED')::int AS "reservedBeds"
      FROM "BedAvailability" b JOIN owned o ON o.id = b."propertyId"
      GROUP BY b."propertyId"
    ),
    spaces AS (
      SELECT bu."propertyId", count(DISTINCT bu.id)::int AS buildings, count(DISTINCT r.id)::int AS rooms
      FROM "Building" bu LEFT JOIN "Floor" f ON f."buildingId" = bu.id LEFT JOIN "Room" r ON r."floorId" = f.id
      JOIN owned o ON o.id = bu."propertyId" GROUP BY bu."propertyId"
    ),
    stays AS (
      SELECT t."propertyId",
        count(*) FILTER (WHERE t."startedAt" IS NOT NULL AND t."endedAt" IS NULL)::int AS "activeTenants",
        count(*) FILTER (WHERE t."startedAt" IS NOT NULL AND t."endedAt" IS NULL AND t."expectedCheckoutDate" >= ${today} AND t."expectedCheckoutDate" <= ${nextWeek})::int AS "upcomingCheckOuts"
      FROM "Tenancy" t JOIN owned o ON o.id = t."propertyId" GROUP BY t."propertyId"
    ),
    arrivals AS (
      SELECT b."propertyId", count(*)::int AS "upcomingCheckIns"
      FROM "Booking" b JOIN owned o ON o.id = b."propertyId"
      WHERE b.status IN ('PENDING','CONFIRMED') AND b."plannedCheckIn" >= ${today} AND b."plannedCheckIn" <= ${nextWeek}
      GROUP BY b."propertyId"
    ),
    billed AS (
      SELECT i."propertyId", COALESCE(sum(i."totalPaise"),0)::bigint AS "rentBilled",
        COALESCE(sum(ib."paidPaise"),0)::bigint AS "rentCollected",
        COALESCE(sum(ib."outstandingPaise"),0)::bigint AS "outstandingRent"
      FROM "Invoice" i JOIN owned o ON o.id = i."propertyId" LEFT JOIN "InvoiceBalance" ib ON ib."invoiceId" = i.id
      WHERE i.type = 'RENT' AND i.state = 'ISSUED' AND i."periodStart" >= ${start} AND i."periodStart" < ${end}
      GROUP BY i."propertyId"
    ),
    income AS (
      SELECT p."propertyId",
        COALESCE(sum(a."amountPaise") FILTER (WHERE i.type = 'RENT'),0)::bigint AS "rentCash",
        COALESCE(sum(a."amountPaise") FILTER (WHERE i.type NOT IN ('RENT','SECURITY_DEPOSIT')),0)::bigint AS "otherIncome"
      FROM "PaymentAllocation" a JOIN "Payment" p ON p.id = a."paymentId" JOIN "Invoice" i ON i.id = a."invoiceId" JOIN owned o ON o.id = p."propertyId"
      WHERE p.state = 'CONFIRMED' AND a."reversedAt" IS NULL AND p."paymentDate" >= ${start} AND p."paymentDate" < ${end}
      GROUP BY p."propertyId"
    ),
    deposit_income AS (
      SELECT p."propertyId", COALESCE(sum(d."amountPaise"),0)::bigint AS "depositDeductions"
      FROM "DepositMovement" d JOIN "PaymentAllocation" a ON a.id = d."allocationId" JOIN "Payment" p ON p.id = a."paymentId" JOIN owned o ON o.id = p."propertyId"
      WHERE d.kind = 'DEDUCTION' AND d.date >= ${start} AND d.date < ${end}
      GROUP BY p."propertyId"
    ),
    expense_stats AS (
      SELECT e."propertyId", COALESCE(sum(e."amountPaise"),0)::bigint AS expenses,
        COALESCE(sum(e."amountPaise") FILTER (WHERE e."salaryId" IS NOT NULL),0)::bigint AS "salaryExpense"
      FROM "Expense" e JOIN owned o ON o.id = e."propertyId"
      WHERE e."reversedAt" IS NULL AND e.date >= ${start} AND e.date < ${end} GROUP BY e."propertyId"
    ),
    deposits AS (
      SELECT i."propertyId", COALESCE(sum(a."amountPaise" - COALESCE((SELECT sum(d."amountPaise") FROM "DepositMovement" d WHERE d."allocationId" = a.id),0)),0)::bigint AS "securityDepositsHeld"
      FROM "PaymentAllocation" a JOIN "Invoice" i ON i.id = a."invoiceId" JOIN "Payment" p ON p.id = a."paymentId" JOIN owned o ON o.id = i."propertyId"
      WHERE i.type = 'SECURITY_DEPOSIT' AND p.state = 'CONFIRMED' AND a."reversedAt" IS NULL GROUP BY i."propertyId"
    ),
    payment_stats AS (
      SELECT pb."propertyId", COALESCE(sum(pb."unallocatedPaise"),0)::bigint AS "unallocatedPayments"
      FROM "PaymentBalance" pb JOIN owned o ON o.id = pb."propertyId" GROUP BY pb."propertyId"
    ),
    bill_stats AS (
      SELECT b."propertyId",
        count(*) FILTER (WHERE b."dueDate" < ${today} AND NOT EXISTS (SELECT 1 FROM "Expense" e WHERE e."billId" = b.id AND e."reversedAt" IS NULL))::int AS "overdueBills",
        COALESCE(sum(b."amountPaise") FILTER (WHERE b."dueDate" >= ${start} AND b."dueDate" < ${end} AND NOT EXISTS (SELECT 1 FROM "Expense" e WHERE e."billId" = b.id AND e."reversedAt" IS NULL)),0)::bigint AS "billsPayable"
      FROM "Bill" b JOIN owned o ON o.id = b."propertyId" WHERE b."voidedAt" IS NULL GROUP BY b."propertyId"
    ),
    operation_stats AS (
      SELECT r."propertyId",
        count(*) FILTER (WHERE r.kind = 'MAINTENANCE' AND r.status NOT IN ('CLOSED','CANCELLED','RESOLVED'))::int AS "openMaintenance",
        count(*) FILTER (WHERE r.kind = 'MAINTENANCE' AND r.priority = 'URGENT' AND r.status NOT IN ('CLOSED','CANCELLED','RESOLVED'))::int AS "urgentMaintenance",
        count(*) FILTER (WHERE r.kind = 'COMPLAINT' AND r.status NOT IN ('CLOSED','CANCELLED','REJECTED','RESOLVED'))::int AS "openComplaints",
        count(*) FILTER (WHERE r.kind = 'COMPLAINT' AND r.priority IN ('HIGH','URGENT') AND r.status NOT IN ('CLOSED','CANCELLED','REJECTED','RESOLVED'))::int AS "highPriorityComplaints"
      FROM "OperationalRequest" r JOIN owned o ON o.id = r."propertyId" GROUP BY r."propertyId"
    )
    SELECT o.id, o.name, o.code, o.status, o.locality, o.city,
      COALESCE(ad.admins, ARRAY[]::text[]) AS admins,
      COALESCE(s.buildings,0)::int AS buildings, COALESCE(s.rooms,0)::int AS rooms,
      COALESCE(iv.beds,0)::int AS beds, COALESCE(iv."operationalBeds",0)::int AS "operationalBeds",
      COALESCE(iv."occupiedBeds",0)::int AS "occupiedBeds", COALESCE(iv."vacantBeds",0)::int AS "vacantBeds",
      COALESCE(iv."reservedBeds",0)::int AS "reservedBeds", COALESCE(st."activeTenants",0)::int AS "activeTenants",
      COALESCE(ar."upcomingCheckIns",0)::int AS "upcomingCheckIns", COALESCE(st."upcomingCheckOuts",0)::int AS "upcomingCheckOuts",
      COALESCE(bl."rentBilled",0)::bigint AS "rentBilled", COALESCE(bl."rentCollected",0)::bigint AS "rentCollected",
      COALESCE(inc."rentCash",0)::bigint AS "rentCash", COALESCE(bl."outstandingRent",0)::bigint AS "outstandingRent",
      (COALESCE(inc."otherIncome",0) + COALESCE(di."depositDeductions",0))::bigint AS "otherIncome", COALESCE(ex.expenses,0)::bigint AS expenses,
      COALESCE(ex."salaryExpense",0)::bigint AS "salaryExpense", COALESCE(dep."securityDepositsHeld",0)::bigint AS "securityDepositsHeld",
      COALESCE(ps."unallocatedPayments",0)::bigint AS "unallocatedPayments", COALESCE(bs."overdueBills",0)::int AS "overdueBills", COALESCE(bs."billsPayable",0)::bigint AS "billsPayable",
      COALESCE(os."openMaintenance",0)::int AS "openMaintenance", COALESCE(os."urgentMaintenance",0)::int AS "urgentMaintenance",
      COALESCE(os."openComplaints",0)::int AS "openComplaints", COALESCE(os."highPriorityComplaints",0)::int AS "highPriorityComplaints"
    FROM owned o LEFT JOIN admin_stats ad ON ad."propertyId" = o.id LEFT JOIN inventory iv ON iv."propertyId" = o.id
      LEFT JOIN spaces s ON s."propertyId" = o.id LEFT JOIN stays st ON st."propertyId" = o.id LEFT JOIN arrivals ar ON ar."propertyId" = o.id
      LEFT JOIN billed bl ON bl."propertyId" = o.id LEFT JOIN income inc ON inc."propertyId" = o.id LEFT JOIN deposit_income di ON di."propertyId" = o.id LEFT JOIN expense_stats ex ON ex."propertyId" = o.id
      LEFT JOIN deposits dep ON dep."propertyId" = o.id LEFT JOIN payment_stats ps ON ps."propertyId" = o.id LEFT JOIN bill_stats bs ON bs."propertyId" = o.id
      LEFT JOIN operation_stats os ON os."propertyId" = o.id
    ORDER BY o.name ASC
    LIMIT ${options.take ?? 500} OFFSET ${options.skip ?? 0}
  `);
  return rows.map((row): PropertyPerformance => {
    const operatingIncome = row.rentCash + row.otherIncome;
    return {
      ...row,
      admins: row.admins ?? [],
      netOperatingResult: operatingIncome - row.expenses,
      collectionRate: percentage(row.rentCollected, row.rentBilled),
      expenseRatio: percentage(row.expenses, operatingIncome),
      occupancyPercent: percentage(
        BigInt(row.occupiedBeds),
        BigInt(row.operationalBeds),
      ),
    };
  });
}

export async function getSuperAdminDashboard(input: SearchParams = {}) {
  const context = await superAdminPeriod(input);
  const includeFixtures = process.env.NODE_ENV !== "production";
  const [properties, identityCounts] = await Promise.all([
    performanceRows(context.period),
    getDb().$queryRaw<{ status: string; _count: number }[]>(Prisma.sql`
      SELECT latest.status::text AS status, count(*)::int AS _count
      FROM (
        SELECT DISTINCT ON (iv."tenantId") iv."tenantId", iv.status
        FROM "IdentityVerification" iv
        WHERE EXISTS (
          SELECT 1 FROM "Tenancy" t JOIN "Property" p ON p.id = t."propertyId"
          WHERE t."tenantId" = iv."tenantId" AND p."ownershipType" = 'APNASTAY'
            AND (${includeFixtures}::boolean OR p."isDevelopmentFixture" = false)
        )
        ORDER BY iv."tenantId", iv."createdAt" DESC, iv.id DESC
      ) latest
      GROUP BY latest.status
    `),
  ]);
  const sum = (select: (row: PropertyPerformance) => bigint) =>
    properties.reduce((total, row) => total + select(row), 0n);
  const count = (select: (row: PropertyPerformance) => number) =>
    properties.reduce((total, row) => total + select(row), 0);
  const totals = {
    properties: properties.length,
    operationalBeds: count((r) => r.operationalBeds),
    occupiedBeds: count((r) => r.occupiedBeds),
    activeTenants: count((r) => r.activeTenants),
    upcomingCheckIns: count((r) => r.upcomingCheckIns),
    upcomingCheckOuts: count((r) => r.upcomingCheckOuts),
    rentBilled: sum((r) => r.rentBilled),
    rentCollected: sum((r) => r.rentCollected),
    outstandingRent: sum((r) => r.outstandingRent),
    rentCash: sum((r) => r.rentCash),
    otherIncome: sum((r) => r.otherIncome),
    expenses: sum((r) => r.expenses),
    salaryExpense: sum((r) => r.salaryExpense),
    billsPayable: sum((r) => r.billsPayable),
    overdueBills: count((r) => r.overdueBills),
    unallocatedPayments: sum((r) => r.unallocatedPayments),
    securityDepositsHeld: sum((r) => r.securityDepositsHeld),
    openMaintenance: count((r) => r.openMaintenance),
    openComplaints: count((r) => r.openComplaints),
  };
  const operatingIncome = totals.rentCash + totals.otherIncome;
  const attention = properties
    .filter(
      (row) =>
        row.outstandingRent > 0n ||
        row.urgentMaintenance > 0 ||
        row.highPriorityComplaints > 0 ||
        row.upcomingCheckOuts > 0 ||
        row.unallocatedPayments > 0n ||
        row.overdueBills > 0,
    )
    .sort((a, b) =>
      a.urgentMaintenance !== b.urgentMaintenance
        ? b.urgentMaintenance - a.urgentMaintenance
        : a.outstandingRent === b.outstandingRent
          ? a.name.localeCompare(b.name)
          : a.outstandingRent > b.outstandingRent
            ? -1
            : 1,
    )
    .slice(0, 8);
  return {
    ...context,
    properties,
    attention,
    identityCounts,
    totals: {
      ...totals,
      operatingIncome,
      netOperatingResult: operatingIncome - totals.expenses,
      occupancyRate: percentage(
        BigInt(totals.occupiedBeds),
        BigInt(totals.operationalBeds),
      ),
      collectionRate: percentage(totals.rentCollected, totals.rentBilled),
      expenseRatio: percentage(totals.expenses, operatingIncome),
    },
  };
}

export async function getSuperAdminProperties(input: SearchParams = {}) {
  const context = await superAdminPeriod(input);
  const q = text(input.q);
  const status = z
    .enum(["all", "ACTIVE", "INACTIVE"])
    .catch("all")
    .parse(input.status);
  const currentPage = page(input.page);
  const where: Prisma.PropertyWhereInput = {
    ownershipType: "APNASTAY",
    ...productionProperty,
    ...(status === "all" ? {} : { status }),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { code: { contains: q, mode: "insensitive" } },
            { locality: { contains: q, mode: "insensitive" } },
            { city: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const [rows, count] = await Promise.all([
    performanceRows(context.period, {
      q,
      status,
      take: 25,
      skip: (currentPage - 1) * 25,
    }),
    getDb().property.count({ where }),
  ]);
  return { ...context, rows, count, q, status, page: currentPage };
}

async function requireOwnedProperty(id: string) {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success) throw new AccessError(404);
  const property = await getDb().property.findFirst({
    where: { id, ownershipType: "APNASTAY", ...productionProperty },
    select: {
      id: true,
      name: true,
      code: true,
      status: true,
      addressLine1: true,
      addressLine2: true,
      locality: true,
      city: true,
      state: true,
      postalCode: true,
      locationUrl: true,
      country: true,
      showFullAddressPublicly: true,
      publicListing: { select: { listingStatus: true, slug: true } },
      amenities: {
        select: {
          amenity: { select: { id: true, name: true, category: true } },
        },
        orderBy: { amenity: { name: "asc" } },
      },
      media: {
        select: {
          id: true,
          storageKey: true,
          altText: true,
          category: true,
          isCover: true,
        },
        orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }],
      },
      financeSettings: true,
      admins: {
        select: {
          id: true,
          createdAt: true,
          user: {
            select: { id: true, name: true, email: true, status: true },
          },
        },
        orderBy: { createdAt: "asc" },
      },
      buildings: {
        select: {
          id: true,
          name: true,
          code: true,
          status: true,
          floors: {
            select: {
              id: true,
              rooms: { select: { id: true, beds: { select: { id: true } } } },
            },
          },
        },
        orderBy: { sortOrder: "asc" },
      },
    },
  });
  if (!property) throw new AccessError(404);
  return property;
}

export async function getSuperAdminProperty(
  id: string,
  input: SearchParams = {},
) {
  const context = await superAdminPeriod(input);
  const property = await requireOwnedProperty(id);
  const [performance, tenants, bookings, operations] = await Promise.all([
    performanceRows(context.period, { propertyId: id, take: 1 }),
    getDb().tenancy.findMany({
      where: { propertyId: id, endedAt: null },
      take: 8,
      orderBy: [{ startedAt: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        lifecycle: true,
        expectedCheckIn: true,
        expectedCheckoutDate: true,
        tenant: { select: { id: true, user: { select: { name: true } } } },
        bedAssignments: {
          where: { endsOn: null },
          take: 1,
          select: {
            bed: {
              select: { bedCode: true, room: { select: { name: true } } },
            },
          },
        },
      },
    }),
    getDb().booking.findMany({
      where: { propertyId: id },
      take: 8,
      orderBy: [{ plannedCheckIn: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        status: true,
        plannedCheckIn: true,
        tenancy: {
          select: { tenant: { select: { user: { select: { name: true } } } } },
        },
        roomType: { select: { name: true } },
      },
    }),
    getDb().operationalRequest.findMany({
      where: {
        propertyId: id,
        status: {
          notIn: ["CLOSED", "CANCELLED", "REJECTED", "COMPLETED", "RESOLVED"],
        },
      },
      take: 10,
      orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        kind: true,
        title: true,
        priority: true,
        status: true,
        createdAt: true,
      },
    }),
  ]);
  return {
    ...context,
    property,
    performance: performance[0],
    tenants,
    bookings,
    operations,
  };
}

export async function getObservationDashboard(
  id: string,
  input: SearchParams = {},
) {
  const detail = await getSuperAdminProperty(id, input);
  const today = date(detail.today);
  const end = date(shiftDays(detail.today, 7));
  const [arrivals, departures, invitations, pendingBookings] =
    await Promise.all([
      getDb().booking.findMany({
        where: {
          propertyId: id,
          status: { in: ["PENDING", "CONFIRMED"] },
          plannedCheckIn: { gte: today, lte: end },
        },
        orderBy: { plannedCheckIn: "asc" },
        take: 30,
        select: {
          id: true,
          plannedCheckIn: true,
          status: true,
          tenancy: {
            select: {
              tenant: { select: { user: { select: { name: true } } } },
            },
          },
          roomType: { select: { name: true } },
        },
      }),
      getDb().tenancy.findMany({
        where: {
          propertyId: id,
          startedAt: { not: null },
          endedAt: null,
          expectedCheckoutDate: { gte: today, lte: end },
        },
        orderBy: { expectedCheckoutDate: "asc" },
        take: 30,
        select: {
          id: true,
          expectedCheckoutDate: true,
          tenant: { select: { user: { select: { name: true } } } },
          bedAssignments: {
            where: { endsOn: null },
            take: 1,
            select: {
              bed: {
                select: { bedCode: true, room: { select: { name: true } } },
              },
            },
          },
        },
      }),
      getDb().invitation.count({
        where: {
          propertyId: id,
          kind: "TENANT",
          consumedAt: null,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
      }),
      getDb().booking.count({ where: { propertyId: id, status: "PENDING" } }),
    ]);
  return { ...detail, arrivals, departures, invitations, pendingBookings };
}

export async function getSuperAdminAdmins(input: SearchParams = {}) {
  await requireSuperAdmin();
  const q = text(input.q);
  const propertyId = text(input.property, 36);
  const status = z
    .enum(["all", "INVITED", "ENABLED", "SUSPENDED"])
    .catch("all")
    .parse(input.status);
  const currentPage = page(input.page);
  const where: Prisma.UserWhereInput = {
    internalRole: "PROPERTY_ADMIN",
    assignment: {
      is: {
        property: { ownershipType: "APNASTAY", ...productionProperty },
        ...(propertyId ? { propertyId } : {}),
      },
    },
    ...(status === "all" ? {} : { status }),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
            {
              assignment: {
                property: { name: { contains: q, mode: "insensitive" } },
              },
            },
          ],
        }
      : {}),
  };
  const [rows, count, properties] = await Promise.all([
    getDb().user.findMany({
      where,
      take: 25,
      skip: (currentPage - 1) * 25,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        emailVerified: true,
        createdAt: true,
        assignment: {
          select: {
            createdAt: true,
            property: {
              select: { id: true, name: true, code: true, status: true },
            },
          },
        },
        invitations: {
          where: { kind: "PROPERTY_ADMIN" },
          take: 1,
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            createdAt: true,
            expiresAt: true,
            consumedAt: true,
            revokedAt: true,
          },
        },
      },
    }),
    getDb().user.count({ where }),
    getDb().property.findMany({
      where: { ownershipType: "APNASTAY", ...productionProperty },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  return { rows, count, properties, q, propertyId, status, page: currentPage };
}

export async function getSuperAdminAdmin(id: string) {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success) throw new AccessError(404);
  const row = await getDb().user.findFirst({
    where: {
      id,
      internalRole: "PROPERTY_ADMIN",
      assignment: {
        property: { ownershipType: "APNASTAY", ...productionProperty },
      },
    },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      emailVerified: true,
      createdAt: true,
      assignment: {
        select: {
          createdAt: true,
          property: {
            select: { id: true, name: true, code: true, status: true },
          },
        },
      },
      invitations: {
        where: { kind: "PROPERTY_ADMIN" },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          createdAt: true,
          expiresAt: true,
          consumedAt: true,
          revokedAt: true,
        },
      },
    },
  });
  if (!row) throw new AccessError(404);
  return row;
}

export async function getSuperAdminTenants(input: SearchParams = {}) {
  await requireSuperAdmin();
  const q = text(input.q);
  const propertyId = text(input.property, 36);
  const status = z
    .enum(["all", "active", "pending", "past"])
    .catch("all")
    .parse(input.status);
  const currentPage = page(input.page);
  const where: Prisma.TenancyWhereInput = {
    property: { ownershipType: "APNASTAY", ...productionProperty },
    ...(propertyId ? { propertyId } : {}),
    ...(status === "active"
      ? { startedAt: { not: null }, endedAt: null }
      : status === "pending"
        ? { startedAt: null, endedAt: null }
        : status === "past"
          ? { endedAt: { not: null } }
          : {}),
    ...(q
      ? {
          OR: [
            {
              tenant: { user: { name: { contains: q, mode: "insensitive" } } },
            },
            {
              tenant: { user: { email: { contains: q, mode: "insensitive" } } },
            },
            { property: { name: { contains: q, mode: "insensitive" } } },
            {
              bedAssignments: {
                some: {
                  endsOn: null,
                  bed: {
                    OR: [
                      { bedCode: { contains: q, mode: "insensitive" } },
                      { room: { name: { contains: q, mode: "insensitive" } } },
                    ],
                  },
                },
              },
            },
          ],
        }
      : {}),
  };
  const [rows, count, properties] = await Promise.all([
    getDb().tenancy.findMany({
      where,
      take: 30,
      skip: (currentPage - 1) * 30,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      select: {
        id: true,
        lifecycle: true,
        expectedCheckIn: true,
        expectedCheckoutDate: true,
        actualCheckInDate: true,
        endedAt: true,
        property: { select: { id: true, name: true } },
        tenant: {
          select: {
            id: true,
            user: { select: { name: true, status: true, emailVerified: true } },
            identityVerifications: {
              take: 1,
              orderBy: { createdAt: "desc" },
              select: { status: true },
            },
          },
        },
        bedAssignments: {
          where: { endsOn: null },
          take: 1,
          select: {
            bed: {
              select: { bedCode: true, room: { select: { name: true } } },
            },
          },
        },
        invoices: {
          where: { state: "ISSUED" },
          select: {
            type: true,
            balance: { select: { outstandingPaise: true } },
          },
        },
        operationalRequests: {
          where: {
            status: {
              notIn: [
                "CLOSED",
                "CANCELLED",
                "REJECTED",
                "COMPLETED",
                "RESOLVED",
              ],
            },
          },
          select: { id: true },
        },
        leavingNotices: {
          where: { status: { notIn: ["COMPLETED", "CANCELLED", "REJECTED"] } },
          take: 1,
          orderBy: { createdAt: "desc" },
          select: { status: true, expectedCheckoutDate: true },
        },
      },
    }),
    getDb().tenancy.count({ where }),
    getDb().property.findMany({
      where: { ownershipType: "APNASTAY", ...productionProperty },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  return {
    rows: rows.map((row) => ({
      ...row,
      outstandingPaise: row.invoices
        .filter((i) => i.type !== "SECURITY_DEPOSIT")
        .reduce((sum, i) => sum + (i.balance?.outstandingPaise ?? 0n), 0n),
      openRequests: row.operationalRequests.length,
    })),
    count,
    properties,
    q,
    propertyId,
    status,
    page: currentPage,
  };
}

export async function getSuperAdminTenant(id: string) {
  await requireSuperAdmin();
  if (!z.uuid().safeParse(id).success) throw new AccessError(404);
  const row = await getDb().tenantProfile.findFirst({
    where: {
      id,
      tenancies: {
        some: {
          property: { ownershipType: "APNASTAY", ...productionProperty },
        },
      },
    },
    select: {
      id: true,
      user: {
        select: { name: true, email: true, status: true, emailVerified: true },
      },
      identityVerifications: {
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          method: true,
          status: true,
          assurance: true,
          initiatedAt: true,
          verifiedAt: true,
          failureCode: true,
        },
      },
      tenancies: {
        where: {
          property: { ownershipType: "APNASTAY", ...productionProperty },
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          lifecycle: true,
          payerType: true,
          expectedCheckIn: true,
          actualCheckInDate: true,
          expectedCheckoutDate: true,
          actualCheckoutDate: true,
          property: { select: { id: true, name: true } },
          booking: {
            select: {
              id: true,
              status: true,
              source: true,
              plannedCheckIn: true,
              expectedCheckoutDate: true,
              roomType: { select: { name: true } },
            },
          },
          bedAssignments: {
            orderBy: { startsOn: "desc" },
            select: {
              startsOn: true,
              endsOn: true,
              bed: {
                select: {
                  bedCode: true,
                  room: {
                    select: {
                      name: true,
                      floor: {
                        select: {
                          name: true,
                          building: { select: { name: true } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          invoices: {
            where: { state: "ISSUED" },
            select: {
              type: true,
              dueDate: true,
              totalPaise: true,
              balance: true,
            },
          },
          operationalRequests: {
            select: { kind: true, status: true, priority: true },
          },
          leavingNotices: {
            orderBy: { createdAt: "desc" },
            take: 5,
            select: {
              status: true,
              intendedLeavingDate: true,
              expectedCheckoutDate: true,
              createdAt: true,
            },
          },
        },
      },
    },
  });
  if (!row) throw new AccessError(404);
  return row;
}

export async function getSuperAdminFinance(input: SearchParams = {}) {
  const dashboard = await getSuperAdminDashboard(input);
  const start = date(dashboard.period.start);
  const end = date(dashboard.period.end);
  const includeFixtures = process.env.NODE_ENV !== "production";
  const trends = await getDb().$queryRaw<
    {
      month: Date;
      rentBilled: bigint;
      rentCollected: bigint;
      revenue: bigint;
      expenses: bigint;
    }[]
  >(Prisma.sql`
    WITH months AS (SELECT generate_series(date_trunc('month', ${start}::timestamp), date_trunc('month', (${end}::timestamp - interval '1 day')), interval '1 month') AS month),
    owned AS (SELECT id FROM "Property" WHERE "ownershipType" = 'APNASTAY' AND (${includeFixtures}::boolean OR "isDevelopmentFixture" = false)),
    billed AS (SELECT date_trunc('month', i."periodStart") AS month, sum(i."totalPaise")::bigint AS billed, sum(ib."paidPaise")::bigint AS collected FROM "Invoice" i JOIN owned o ON o.id=i."propertyId" LEFT JOIN "InvoiceBalance" ib ON ib."invoiceId"=i.id WHERE i.type='RENT' AND i.state='ISSUED' AND i."periodStart">=${start} AND i."periodStart"<${end} GROUP BY 1),
    income AS (SELECT date_trunc('month', p."paymentDate") AS month, sum(a."amountPaise") FILTER (WHERE i.type <> 'SECURITY_DEPOSIT')::bigint AS revenue FROM "PaymentAllocation" a JOIN "Payment" p ON p.id=a."paymentId" JOIN "Invoice" i ON i.id=a."invoiceId" JOIN owned o ON o.id=p."propertyId" WHERE p.state='CONFIRMED' AND a."reversedAt" IS NULL AND p."paymentDate">=${start} AND p."paymentDate"<${end} GROUP BY 1),
    deductions AS (SELECT date_trunc('month', d.date) AS month, sum(d."amountPaise")::bigint AS revenue FROM "DepositMovement" d JOIN "PaymentAllocation" a ON a.id=d."allocationId" JOIN "Payment" p ON p.id=a."paymentId" JOIN owned o ON o.id=p."propertyId" WHERE d.kind='DEDUCTION' AND d.date>=${start} AND d.date<${end} GROUP BY 1),
    spent AS (SELECT date_trunc('month', e.date) AS month, sum(e."amountPaise")::bigint AS expenses FROM "Expense" e JOIN owned o ON o.id=e."propertyId" WHERE e."reversedAt" IS NULL AND e.date>=${start} AND e.date<${end} GROUP BY 1)
    SELECT m.month, COALESCE(b.billed,0)::bigint AS "rentBilled", COALESCE(b.collected,0)::bigint AS "rentCollected", (COALESCE(i.revenue,0) + COALESCE(d.revenue,0))::bigint AS revenue, COALESCE(s.expenses,0)::bigint AS expenses FROM months m LEFT JOIN billed b ON b.month=m.month LEFT JOIN income i ON i.month=m.month LEFT JOIN deductions d ON d.month=m.month LEFT JOIN spent s ON s.month=m.month ORDER BY m.month
  `);
  return { ...dashboard, trends };
}

export async function getPartnerRelationships(input: SearchParams = {}) {
  await requireSuperAdmin();
  const q = text(input.q);
  const status = z
    .enum(["all", "ONBOARDING", "ACTIVE", "SUSPENDED"])
    .catch("all")
    .parse(input.status);
  const currentPage = page(input.page);
  const where: Prisma.PartnerOrganizationWhereInput = {
    ...(process.env.NODE_ENV === "production"
      ? { memberships: { some: { user: { isDevelopmentFixture: false } } } }
      : {}),
    ...(status === "all" ? {} : { status }),
    ...(q
      ? {
          OR: [
            { legalName: { contains: q, mode: "insensitive" } },
            {
              properties: {
                some: {
                  OR: [
                    { name: { contains: q, mode: "insensitive" } },
                    { code: { contains: q, mode: "insensitive" } },
                    { city: { contains: q, mode: "insensitive" } },
                  ],
                },
              },
            },
          ],
        }
      : {}),
  };
  const [rows, count] = await Promise.all([
    getDb().partnerOrganization.findMany({
      where,
      take: 25,
      skip: (currentPage - 1) * 25,
      orderBy: { legalName: "asc" },
      select: {
        id: true,
        legalName: true,
        status: true,
        serviceMode: true,
        createdAt: true,
        properties: {
          where: { ownershipType: "PARTNER", ...productionProperty },
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            code: true,
            status: true,
            city: true,
            locality: true,
            publicListing: { select: { listingStatus: true, slug: true } },
          },
        },
        _count: { select: { memberships: true } },
        subscription: {
          select: {
            id: true,
            status: true,
            paymentState: true,
            currentPeriodEnd: true,
            plan: { select: { name: true, publishedListingLimit: true } },
          },
        },
      },
    }),
    getDb().partnerOrganization.count({ where }),
  ]);
  return { rows, count, q, status, page: currentPage };
}

export async function getAuditLog(input: SearchParams = {}) {
  await requireSuperAdmin();
  const actor = text(input.actor, 36);
  const propertyId = text(input.property, 36);
  const action = text(input.action, 100);
  const resource = text(input.resource, 100);
  const from = z.iso.date().safeParse(input.from);
  const to = z.iso.date().safeParse(input.to);
  const currentPage = page(input.page);
  const propertyScope: Prisma.AuditEventWhereInput = propertyId
    ? {
        propertyId,
        property: { ownershipType: "APNASTAY", ...productionProperty },
      }
    : {
        OR: [
          { property: { ownershipType: "APNASTAY", ...productionProperty } },
          {
            propertyId: null,
            OR: [{ actorId: null }, { actor: { internalRole: "SUPER_ADMIN" } }],
          },
        ],
      };
  const resourceScope: Prisma.AuditEventWhereInput = resource
    ? {
        OR: [
          { subjectId: { contains: resource, mode: "insensitive" } },
          { subjectType: { contains: resource, mode: "insensitive" } },
        ],
      }
    : {};
  const where: Prisma.AuditEventWhereInput = {
    AND: [propertyScope, resourceScope],
    ...(actor ? { actorId: actor } : {}),
    ...(action ? { action } : {}),
    ...(from.success || to.success
      ? {
          createdAt: {
            ...(from.success
              ? { gte: new Date(`${from.data}T00:00:00Z`) }
              : {}),
            ...(to.success
              ? { lt: new Date(`${shiftDays(to.data, 1)}T00:00:00Z`) }
              : {}),
          },
        }
      : {}),
  };
  const [rows, count, properties, actors, actions] = await Promise.all([
    getDb().auditEvent.findMany({
      where,
      take: 50,
      skip: (currentPage - 1) * 50,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        createdAt: true,
        action: true,
        subjectType: true,
        subjectId: true,
        metadata: true,
        actor: { select: { id: true, name: true } },
        property: { select: { id: true, name: true, ownershipType: true } },
      },
    }),
    getDb().auditEvent.count({ where }),
    getDb().property.findMany({
      where: { ownershipType: "APNASTAY", ...productionProperty },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    getDb().user.findMany({
      where: { auditEvents: { some: propertyScope } },
      take: 200,
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    getDb().auditEvent.groupBy({
      by: ["action"],
      where: propertyScope,
      orderBy: { action: "asc" },
      take: 200,
    }),
  ]);
  return {
    rows,
    count,
    properties,
    actors,
    actions: actions.map((item) => item.action),
    actor,
    propertyId,
    action,
    resource,
    from: from.success ? from.data : "",
    to: to.success ? to.data : "",
    page: currentPage,
  };
}

export async function getSystemSettings() {
  await requireSuperAdmin();
  const env = getEnv();
  const identity = identityAvailability();
  const [propertySettings, properties] = await Promise.all([
    getDb().propertyFinanceSettings.count({
      where: { property: { ownershipType: "APNASTAY", ...productionProperty } },
    }),
    getDb().property.count({
      where: { ownershipType: "APNASTAY", ...productionProperty },
    }),
  ]);
  return {
    timeZone: env.APP_TIMEZONE,
    defaultCurrency: "INR" as const,
    supportedCurrencies: ["INR"] as const,
    emailProvider:
      env.EMAIL_PROVIDER === "smtp" ? "Configured" : "Development only",
    identity,
    financeConfiguration: { configured: propertySettings, total: properties },
  };
}

export async function getOwnedPropertyOptions() {
  await requireSuperAdmin();
  return getDb().property.findMany({
    where: {
      ownershipType: "APNASTAY",
      status: "ACTIVE",
      ...productionProperty,
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
  });
}
