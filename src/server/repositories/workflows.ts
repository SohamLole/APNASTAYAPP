import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/database/client";
import {
  requirePropertyAdmin,
  requireTenant,
} from "@/server/authorization/guards";
import { AccessError } from "@/server/security/errors";
import { inactive, noticeState, type Kind } from "@/domain/operations/domain";
import { getEnv } from "@/server/config/env";
export type Params = Record<string, string | string[] | undefined>;
export function filters(p: Params = {}) {
  const str = (k: string) =>
    typeof p[k] === "string"
      ? (p[k] as string)
          .normalize("NFKC")
          .replace(/[\u0000-\u001f]/g, "")
          .trim()
          .slice(0, 120)
      : "";
  return {
    q: str("q"),
    status: str("status") || "open",
    page: /^[1-9]\d{0,3}$/.test(str("page"))
      ? Math.min(1000, Number(str("page")))
      : 1,
    priority: str("priority"),
    category: str("category"),
    staffId: z.uuid().safeParse(p.staffId).success ? String(p.staffId) : "",
    buildingId: z.uuid().safeParse(p.buildingId).success
      ? String(p.buildingId)
      : "",
    sort: str("sort") === "oldest" ? ("asc" as const) : ("desc" as const),
  };
}
export const requestSelect = {
  id: true,
  kind: true,
  title: true,
  description: true,
  category: true,
  priority: true,
  status: true,
  origin: true,
  version: true,
  createdAt: true,
  completedAt: true,
  closedAt: true,
  resolution: true,
  creator: { select: { name: true } },
  reportedStaff: { select: { name: true } },
  assignedStaff: { select: { id: true, name: true, employmentStatus: true } },
  tenancy: {
    select: {
      id: true,
      tenantId: true,
      tenant: { select: { user: { select: { name: true } } } },
    },
  },
  maintenance: {
    include: {
      building: { select: { name: true } },
      floor: { select: { name: true } },
      room: { select: { name: true } },
      bed: { select: { bedCode: true } },
    },
  },
  complaint: { select: { confidentiality: true } },
} satisfies Prisma.OperationalRequestSelect;
export async function getRequests(kind: Kind, p: Params = {}) {
  const { assignedPropertyId: propertyId } = await requirePropertyAdmin(),
    f = filters(p);
  const where: Prisma.OperationalRequestWhereInput = {
    propertyId,
    kind,
    ...(f.status === "open"
      ? { status: { notIn: inactive } }
      : f.status === "all"
        ? {}
        : { status: f.status }),
    ...(f.q
      ? {
          OR: [
            { title: { contains: f.q, mode: "insensitive" } },
            { description: { contains: f.q, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(["LOW", "NORMAL", "HIGH", "URGENT"].includes(f.priority)
      ? { priority: f.priority as "LOW" | "NORMAL" | "HIGH" | "URGENT" }
      : {}),
    ...(f.category ? { category: f.category } : {}),
    ...(f.staffId ? { assignedStaffId: f.staffId } : {}),
    ...(f.buildingId ? { maintenance: { buildingId: f.buildingId } } : {}),
  };
  const [rows, count] = await getDb().$transaction([
    getDb().operationalRequest.findMany({
      where,
      select: requestSelect,
      orderBy: [{ createdAt: f.sort }, { id: "asc" }],
      take: 30,
      skip: (f.page - 1) * 30,
    }),
    getDb().operationalRequest.count({ where }),
  ]);
  return { rows, count, ...f };
}
export async function getRequest(id: string, kind: Kind, eventPage = 1) {
  const { assignedPropertyId: propertyId } = await requirePropertyAdmin();
  if (!z.uuid().safeParse(id).success) throw new AccessError(404);
  const row = await getDb().operationalRequest.findFirst({
    where: { id, propertyId, kind },
    select: {
      ...requestSelect,
      events: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 50,
        skip: (Math.max(1, Math.min(1000, eventPage)) - 1) * 50,
        select: {
          id: true,
          type: true,
          body: true,
          visibility: true,
          createdAt: true,
          actor: { select: { name: true } },
        },
      },
      _count: { select: { events: true } },
    },
  });
  if (!row) throw new AccessError(404);
  return row;
}
export async function getWorkflowOptions() {
  const { assignedPropertyId: propertyId } = await requirePropertyAdmin(),
    db = getDb();
  const [buildings, floors, rooms, beds, stays, staff, settings] =
    await Promise.all([
      db.building.findMany({
        where: { propertyId },
        select: { id: true, name: true },
        take: 200,
      }),
      db.floor.findMany({
        where: { building: { propertyId } },
        select: { id: true, name: true, building: { select: { name: true } } },
        take: 300,
      }),
      db.room.findMany({
        where: { floor: { building: { propertyId } } },
        select: {
          id: true,
          name: true,
          floor: {
            select: { name: true, building: { select: { name: true } } },
          },
        },
        take: 500,
      }),
      db.bed.findMany({
        where: { room: { floor: { building: { propertyId } } } },
        select: { id: true, bedCode: true, room: { select: { name: true } } },
        take: 1000,
      }),
      db.tenancy.findMany({
        where: { propertyId, endedAt: null },
        select: {
          id: true,
          tenant: { select: { user: { select: { name: true } } } },
        },
        take: 500,
      }),
      db.staffPayee.findMany({
        where: { propertyId, active: true, employmentStatus: "ACTIVE" },
        select: { id: true, name: true },
        take: 500,
      }),
      db.propertyFinanceSettings.findUnique({
        where: { propertyId },
        select: { timeZone: true },
      }),
    ]);
  return {
    buildings,
    floors: floors.map((f) => ({
      id: f.id,
      name: f.building.name + " / " + f.name,
    })),
    rooms: rooms.map((r) => ({
      id: r.id,
      name: r.floor.building.name + " / " + r.floor.name + " / " + r.name,
    })),
    beds: beds.map((b) => ({
      id: b.id,
      name: b.room.name + " / " + b.bedCode,
    })),
    stays: stays.map((s) => ({ id: s.id, name: s.tenant.user.name })),
    staff,
    timeZone: settings?.timeZone ?? getEnv().APP_TIMEZONE,
  };
}
export async function getStaff(p: Params = {}) {
  const { assignedPropertyId: propertyId } = await requirePropertyAdmin(),
    f = filters(p);
  const role = typeof p.role === "string" ? p.role : "";
  const where: Prisma.StaffPayeeWhereInput = {
    propertyId,
    ...(f.q ? { name: { contains: f.q, mode: "insensitive" } } : {}),
    ...(["ACTIVE", "INACTIVE", "LEFT"].includes(f.status)
      ? { employmentStatus: f.status as "ACTIVE" | "INACTIVE" | "LEFT" }
      : {}),
    ...([
      "PROPERTY_MANAGER",
      "CARETAKER",
      "HOUSEKEEPING",
      "SECURITY",
      "MAINTENANCE",
      "OTHER",
    ].includes(role)
      ? { role: role as "OTHER" }
      : {}),
  };
  const [rows, count] = await getDb().$transaction([
    getDb().staffPayee.findMany({
      where,
      orderBy: { name: "asc" },
      take: 30,
      skip: (f.page - 1) * 30,
      include: {
        _count: {
          select: { assignments: { where: { status: { notIn: inactive } } } },
        },
      },
    }),
    getDb().staffPayee.count({ where }),
  ]);
  return { rows, count, ...f, role };
}
export async function getStaffMember(id: string) {
  const { assignedPropertyId: propertyId } = await requirePropertyAdmin();
  if (!z.uuid().safeParse(id).success) throw new AccessError(404);
  const row = await getDb().staffPayee.findFirst({
    where: { id, propertyId },
    include: {
      assignments: {
        orderBy: { updatedAt: "desc" },
        take: 30,
        select: { id: true, kind: true, title: true, status: true },
      },
    },
  });
  if (!row) throw new AccessError(404);
  return row;
}
export async function getNotices(p: Params = {}) {
  const { assignedPropertyId: propertyId } = await requirePropertyAdmin(),
    f = filters(p);
  const where: Prisma.NoticeWhereInput = {
    propertyId,
    ...(f.q ? { title: { contains: f.q, mode: "insensitive" } } : {}),
    ...(["DRAFT", "ARCHIVED"].includes(f.status)
      ? { status: f.status }
      : f.status === "PUBLISHED"
        ? {
            status: "PUBLISHED",
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          }
        : f.status === "EXPIRED"
          ? { status: "PUBLISHED", expiresAt: { lte: new Date() } }
          : {}),
  };
  const [rows, count] = await getDb().$transaction([
    getDb().notice.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 30,
      skip: (f.page - 1) * 30,
      include: { _count: { select: { recipients: true } } },
    }),
    getDb().notice.count({ where }),
  ]);
  return {
    rows: rows.map((r) => ({ ...r, displayStatus: noticeState(r) })),
    count,
    ...f,
  };
}
export async function getNotice(id: string) {
  const { assignedPropertyId: propertyId } = await requirePropertyAdmin();
  if (!z.uuid().safeParse(id).success) throw new AccessError(404);
  const row = await getDb().notice.findFirst({
    where: { id, propertyId },
    include: {
      recipients: {
        take: 100,
        orderBy: { tenantId: "asc" },
        select: {
          tenantId: true,
          readAt: true,
          acknowledgedAt: true,
          tenant: { select: { user: { select: { name: true } } } },
        },
      },
      _count: { select: { recipients: true } },
    },
  });
  if (!row) throw new AccessError(404);
  return { ...row, displayStatus: noticeState(row) };
}
// Whitelist projections. No internal events, assignee contacts, complaint confidentiality,
// financial context or document storage keys can cross the tenant boundary.
export async function getMyOperations(kind: Kind, page = 1, id?: string) {
  const { tenantId } = await requireTenant();
  if (id && !z.uuid().safeParse(id).success) throw new AccessError(404);
  const rows = await getDb().operationalRequest.findMany({
    where: { kind, ...(id ? { id } : {}), tenancy: { tenantId } },
    orderBy: { createdAt: "desc" },
    take: 30,
    skip: (Math.max(1, Math.min(1000, Math.trunc(page) || 1)) - 1) * 30,
    select: {
      id: true,
      kind: true,
      title: true,
      description: true,
      category: true,
      priority: true,
      status: true,
      createdAt: true,
      resolution: true,
      maintenance: { select: { scheduledAt: true } },
      events: {
        where: { visibility: "TENANT_VISIBLE" },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, type: true, body: true, createdAt: true },
      },
    },
  });
  if (id && !rows.length) throw new AccessError(404);
  return rows;
}
export const getMyMaintenanceRequests = (page = 1, id?: string) =>
  getMyOperations("MAINTENANCE", page, id);
export const getMyComplaints = (page = 1, id?: string) =>
  getMyOperations("COMPLAINT", page, id);
export const getMyRequests = (page = 1, id?: string) =>
  getMyOperations("REQUEST", page, id);
const liveNotice: Prisma.NoticeWhereInput = {
  status: "PUBLISHED",
  OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
};

export async function getMyNoticeHighlights(take = 6) {
  const { tenantId } = await requireTenant();
  return getDb().noticeRecipient.findMany({
    where: {
      tenantId,
      notice: {
        status: "PUBLISHED",
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    },
    orderBy: [{ eligibleAt: "desc" }, { noticeId: "desc" }],
    take,
    select: {
      noticeId: true,
      notice: { select: { title: true, priority: true } },
    },
  });
}

export async function getMyNotice(id: string) {
  const { tenantId } = await requireTenant();
  return getDb().noticeRecipient.findFirst({
    where: {
      tenantId,
      noticeId: id,
      notice: {
        status: "PUBLISHED",
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    },
    select: {
      noticeId: true,
      readAt: true,
      acknowledgedAt: true,
      notice: {
        select: {
          title: true,
          body: true,
          priority: true,
          publishedAt: true,
          acknowledgementRequired: true,
        },
      },
    },
  });
}
export async function getMyNotices(page = 1) {
  const { tenantId } = await requireTenant();
  return getDb().noticeRecipient.findMany({
    where: {
      tenantId,
      notice: {
        ...liveNotice,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    },
    orderBy: { eligibleAt: "desc" },
    take: 30,
    skip: (Math.max(1, Math.min(1000, Math.trunc(page) || 1)) - 1) * 30,
    select: {
      noticeId: true,
      readAt: true,
      acknowledgedAt: true,
      notice: {
        select: {
          title: true,
          body: true,
          priority: true,
          publishedAt: true,
          expiresAt: true,
          acknowledgementRequired: true,
        },
      },
    },
  });
}
export async function getMyNoticeUnreadCount() {
  const { tenantId } = await requireTenant();
  return getDb().noticeRecipient.count({
    where: {
      tenantId,
      readAt: null,
      notice: {
        status: "PUBLISHED",
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    },
  });
}
export async function getWorkflowSummary() {
  const { assignedPropertyId: propertyId } = await requirePropertyAdmin(),
    db = getDb(),
    now = new Date();
  const [counts, urgent, scheduled, overdue, settings] = await Promise.all([
    db.operationalRequest.groupBy({
      by: ["kind"],
      where: { propertyId, status: { notIn: inactive } },
      _count: true,
    }),
    db.operationalRequest.count({
      where: {
        propertyId,
        kind: "MAINTENANCE",
        priority: "URGENT",
        status: { notIn: inactive },
      },
    }),
    db.operationalRequest.findMany({
      where: {
        propertyId,
        kind: "MAINTENANCE",
        status: { notIn: inactive },
        maintenance: {
          scheduledAt: {
            gte: new Date(now.getTime() - 86400000),
            lte: new Date(now.getTime() + 7 * 86400000),
          },
        },
      },
      select: requestSelect,
      orderBy: { maintenance: { scheduledAt: "asc" } },
      take: 20,
    }),
    db.operationalRequest.count({
      where: {
        propertyId,
        kind: "MAINTENANCE",
        status: { notIn: inactive },
        maintenance: { scheduledAt: { lt: now } },
      },
    }),
    db.propertyFinanceSettings.findUnique({
      where: { propertyId },
      select: { timeZone: true },
    }),
  ]);
  return {
    counts,
    urgent,
    scheduled,
    overdue,
    timeZone: settings?.timeZone ?? getEnv().APP_TIMEZONE,
  };
}
