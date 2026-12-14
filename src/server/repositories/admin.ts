import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/database/client";
import { requirePropertyAdmin } from "@/server/authorization/guards";
import { AccessError } from "@/server/security/errors";
import {
  businessToday,
  dateValue,
  dayValue,
  occupancy,
} from "@/domain/admin/domain";

const personSelect = {
  id: true,
  phone: true,
  user: {
    select: { name: true, email: true, status: true, emailVerified: true },
  },
} satisfies Prisma.TenantProfileSelect;
const bedSelect = {
  id: true,
  bedCode: true,
  room: {
    select: {
      name: true,
      floor: { select: { name: true, building: { select: { name: true } } } },
    },
  },
} satisfies Prisma.BedSelect;
const staySelect = {
  id: true,
  lifecycle: true,
  expectedCheckIn: true,
  expectedCheckoutDate: true,
  actualCheckInDate: true,
  actualCheckoutDate: true,
  startedAt: true,
  endedAt: true,
  tenant: { select: personSelect },
  bedAssignments: {
    where: { endsOn: null },
    select: { bed: { select: bedSelect } },
  },
} satisfies Prisma.TenancySelect;
const bookingSelect = {
  id: true,
  status: true,
  source: true,
  plannedCheckIn: true,
  expectedCheckoutDate: true,
  bedId: true,
  roomTypeId: true,
  roomType: { select: { name: true } },
  bed: { select: bedSelect },
  tenancy: { select: staySelect },
} satisfies Prisma.BookingSelect;
const mapBedSelect = {
  id: true,
  bedCode: true,
  status: true,
  sortOrder: true,
  assignments: {
    where: { endsOn: null },
    select: {
      startsOn: true,
      tenancy: {
        select: {
          id: true,
          expectedCheckoutDate: true,
          lifecycle: true,
          tenant: { select: { id: true, user: { select: { name: true } } } },
        },
      },
    },
  },
  bookings: {
    where: { status: "CONFIRMED" },
    select: {
      id: true,
      plannedCheckIn: true,
      expectedCheckoutDate: true,
      tenancy: {
        select: { tenant: { select: { user: { select: { name: true } } } } },
      },
    },
  },
} satisfies Prisma.BedSelect;
const mapRoomSelect = {
  id: true,
  name: true,
  capacity: true,
  status: true,
  isPublic: true,
  roomTypeId: true,
  monthlyRentPaise: true,
  depositPaise: true,
  amenities: { select: { amenityId: true } },
  roomType: { select: { name: true } },
  beds: {
    orderBy: [{ sortOrder: "asc" }, { bedCode: "asc" }],
    select: mapBedSelect,
  },
} satisfies Prisma.RoomSelect;

export async function getAdminInventory() {
  const scope = await requirePropertyAdmin();
  return getDb().$transaction(
    async (tx) => {
      const [buildings, states, types, amenities] = await Promise.all([
        tx.building.findMany({
          where: { propertyId: scope.assignedPropertyId },
          orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
          select: {
            id: true,
            name: true,
            code: true,
            sortOrder: true,
            status: true,
            floors: {
              orderBy: [{ sortOrder: "asc" }, { number: "asc" }],
              select: {
                id: true,
                name: true,
                number: true,
                sortOrder: true,
                status: true,
                rooms: { orderBy: { name: "asc" }, select: mapRoomSelect },
              },
            },
          },
        }),
        tx.bedAvailability.findMany({
          where: { propertyId: scope.assignedPropertyId },
        }),
        tx.roomType.findMany({
          where: { propertyId: scope.assignedPropertyId },
          select: { id: true, name: true, sharingCapacity: true },
          orderBy: { sharingCapacity: "asc" },
        }),
        tx.propertyAmenity.findMany({
          where: { propertyId: scope.assignedPropertyId },
          select: { amenity: { select: { id: true, name: true } } },
        }),
      ]);
      const stateById = new Map(states.map((b) => [b.bedId, b.state]));
      return {
        summary: occupancy(states.map((b) => b.state)),
        types,
        amenities: amenities.map((a) => a.amenity),
        buildings: buildings.map((b) => ({
          ...b,
          floors: b.floors.map((f) => ({
            ...f,
            rooms: f.rooms.map((r) => ({
              ...r,
              monthlyRent:
                r.monthlyRentPaise === null
                  ? null
                  : decimalMoney(r.monthlyRentPaise),
              deposit:
                r.depositPaise === null ? null : decimalMoney(r.depositPaise),
              monthlyRentPaise: undefined,
              depositPaise: undefined,
              beds: r.beds.map((bed) => ({
                id: bed.id,
                bedCode: bed.bedCode,
                operationalStatus: bed.status,
                sortOrder: bed.sortOrder,
                state: stateById.get(bed.id) ?? "UNAVAILABLE",
                resident: bed.assignments[0]
                  ? {
                      name: bed.assignments[0].tenancy.tenant.user.name,
                      tenantId: bed.assignments[0].tenancy.tenant.id,
                      tenancyId: bed.assignments[0].tenancy.id,
                      lifecycle: bed.assignments[0].tenancy.lifecycle,
                      checkIn: dayValue(bed.assignments[0].startsOn),
                      checkout: dayValue(
                        bed.assignments[0].tenancy.expectedCheckoutDate,
                      ),
                    }
                  : null,
                booking: bed.bookings[0]
                  ? {
                      id: bed.bookings[0].id,
                      name: bed.bookings[0].tenancy.tenant.user.name,
                      checkIn: dayValue(bed.bookings[0].plannedCheckIn),
                      checkout: dayValue(bed.bookings[0].expectedCheckoutDate),
                    }
                  : null,
              })),
            })),
          })),
        })),
      };
    },
    { isolationLevel: "RepeatableRead", timeout: 15000 },
  );
}
function decimalMoney(paise: bigint) {
  return `${paise / 100n}.${(paise % 100n).toString().padStart(2, "0")}`;
}
export type AdminInventory = Awaited<ReturnType<typeof getAdminInventory>>;
export type SearchParams = Record<string, string | string[] | undefined>;
function filters(params: SearchParams) {
  const q =
    typeof params.q === "string"
      ? params.q
          .normalize("NFKC")
          .replace(/[\u0000-\u001f]/g, "")
          .trim()
          .slice(0, 120)
      : "";
  const status = typeof params.status === "string" ? params.status : "all";
  const page =
    typeof params.page === "string" && /^\d{1,4}$/.test(params.page)
      ? Math.max(1, Math.min(1000, Number(params.page)))
      : 1;
  return { q, status, page };
}
export async function getAdminTenants(params: SearchParams = {}) {
  const { assignedPropertyId: propertyId } = await requirePropertyAdmin();
  const f = filters(params);
  const where: Prisma.TenancyWhereInput = {
    propertyId,
    ...(f.status === "active"
      ? { startedAt: { not: null }, endedAt: null }
      : f.status === "past"
        ? { endedAt: { not: null } }
        : f.status === "pending"
          ? { startedAt: null, endedAt: null }
          : {}),
    ...(f.q
      ? {
          OR: [
            {
              tenant: {
                user: { name: { contains: f.q, mode: "insensitive" } },
              },
            },
            {
              tenant: {
                user: { email: { contains: f.q, mode: "insensitive" } },
              },
            },
            { tenant: { phone: { contains: f.q } } },
            {
              bedAssignments: {
                some: {
                  endsOn: null,
                  bed: {
                    OR: [
                      { bedCode: { contains: f.q, mode: "insensitive" } },
                      {
                        room: { name: { contains: f.q, mode: "insensitive" } },
                      },
                    ],
                  },
                },
              },
            },
          ],
        }
      : {}),
  };
  const [rows, count] = await getDb().$transaction(
    [
      getDb().tenancy.findMany({
        where,
        select: staySelect,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (f.page - 1) * 30,
        take: 30,
      }),
      getDb().tenancy.count({ where }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  return { rows, count, ...f };
}
export async function getAdminTenant(id: string) {
  const { assignedPropertyId: propertyId } = await requirePropertyAdmin();
  if (!z.uuid().safeParse(id).success) throw new AccessError(404);
  const row = await getDb().tenantProfile.findFirst({
    where: { id, tenancies: { some: { propertyId } } },
    select: {
      ...personSelect,
      identityVerifications: {
        select: {
          method: true,
          status: true,
          assurance: true,
          provider: true,
          identifierLast4: true,
          failureCode: true,
          initiatedAt: true,
          verifiedAt: true,
          sourceDocumentId: true,
        },
        orderBy: { createdAt: "desc" },
      },
      tenancies: {
        where: { propertyId },
        select: {
          ...staySelect,
          booking: { select: bookingSelect },
          bedAssignments: {
            orderBy: { startsOn: "desc" },
            select: {
              id: true,
              startsOn: true,
              endsOn: true,
              bed: { select: bedSelect },
            },
          },
        },
      },
      user: {
        select: {
          name: true,
          email: true,
          status: true,
          emailVerified: true,
          invitations: {
            where: { propertyId, kind: "TENANT" },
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
      },
    },
  });
  if (!row) throw new AccessError(404);
  return row;
}
export async function getAdminBookings(params: SearchParams = {}) {
  const { assignedPropertyId: propertyId } = await requirePropertyAdmin();
  const f = filters(params);
  const parsed = z
    .enum([
      "PENDING",
      "CONFIRMED",
      "CHECKED_IN",
      "CHECKED_OUT",
      "CANCELLED",
      "EXPIRED",
    ])
    .safeParse(f.status);
  const where: Prisma.BookingWhereInput = {
    propertyId,
    ...(parsed.success
      ? { status: parsed.data }
      : f.status === "upcoming"
        ? {
            status: { in: ["PENDING", "CONFIRMED"] },
            plannedCheckIn: { gte: dateValue(businessToday()) },
          }
        : f.status === "past"
          ? { status: { in: ["CANCELLED", "EXPIRED", "CHECKED_OUT"] } }
          : {}),
    ...(f.q
      ? {
          tenancy: {
            tenant: { user: { name: { contains: f.q, mode: "insensitive" } } },
          },
        }
      : {}),
  };
  const [rows, count] = await getDb().$transaction(
    [
      getDb().booking.findMany({
        where,
        select: bookingSelect,
        orderBy: [{ plannedCheckIn: "desc" }, { id: "asc" }],
        take: 30,
        skip: (f.page - 1) * 30,
      }),
      getDb().booking.count({ where }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  return { rows, count, ...f };
}
export async function getBookingOptions() {
  const { assignedPropertyId: propertyId } = await requirePropertyAdmin();
  const [stays, types, beds] = await Promise.all([
    getDb().tenancy.findMany({
      where: {
        propertyId,
        startedAt: null,
        endedAt: null,
        booking: null,
        lifecycle: { notIn: ["SUSPENDED", "CHECKED_OUT"] },
      },
      select: {
        id: true,
        tenant: { select: { user: { select: { name: true } } } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    getDb().roomType.findMany({
      where: { propertyId },
      select: { id: true, name: true },
    }),
    getDb().bed.findMany({
      where: { room: { floor: { building: { propertyId } } } },
      select: {
        ...bedSelect,
        room: {
          select: {
            name: true,
            roomTypeId: true,
            floor: {
              select: { name: true, building: { select: { name: true } } },
            },
          },
        },
      },
    }),
  ]);
  const vacant = new Set(
    (
      await getDb().bedAvailability.findMany({
        where: { propertyId, state: "VACANT" },
        select: { bedId: true },
      })
    ).map((b) => b.bedId),
  );
  return {
    stays: stays.map((s) => ({ id: s.id, name: s.tenant.user.name })),
    types,
    beds: beds
      .filter((b) => vacant.has(b.id))
      .map((b) => ({
        id: b.id,
        roomTypeId: b.room.roomTypeId,
        name: `${b.room.floor.building.name} / ${b.room.floor.name} / ${b.room.name} · ${b.bedCode}`,
      })),
  };
}
export async function getAdminDashboard() {
  const { assignedPropertyId: propertyId } = await requirePropertyAdmin();
  const today = businessToday(),
    end = new Date(dateValue(today).getTime() + 7 * 86400000);
  return getDb().$transaction(
    async (tx) => {
      const [states, arrivals, departures, invitations, pending] =
        await Promise.all([
          tx.bedAvailability.findMany({
            where: { propertyId },
            select: { state: true },
          }),
          tx.booking.findMany({
            where: {
              propertyId,
              status: { in: ["PENDING", "CONFIRMED"] },
              plannedCheckIn: { gte: dateValue(today), lte: end },
            },
            select: bookingSelect,
            orderBy: { plannedCheckIn: "asc" },
            take: 30,
          }),
          tx.tenancy.findMany({
            where: {
              propertyId,
              startedAt: { not: null },
              endedAt: null,
              expectedCheckoutDate: { gte: dateValue(today), lte: end },
            },
            select: staySelect,
            orderBy: { expectedCheckoutDate: "asc" },
            take: 30,
          }),
          tx.invitation.count({
            where: {
              propertyId,
              kind: "TENANT",
              consumedAt: null,
              revokedAt: null,
              expiresAt: { gt: new Date() },
            },
          }),
          tx.booking.count({ where: { propertyId, status: "PENDING" } }),
        ]);
      return {
        today,
        summary: occupancy(states.map((s) => s.state)),
        arrivals,
        departures,
        invitations,
        pending,
      };
    },
    { isolationLevel: "RepeatableRead", timeout: 15000 },
  );
}
