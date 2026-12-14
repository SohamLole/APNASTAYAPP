import "dotenv/config";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, it, expect, vi } from "vitest";
import { publicFixtureDb } from "../helpers/public-listings";
import { getDb } from "@/database/client";
import { seedDevelopmentFixtures } from "@/server/services/development/fixtures";
import {
  runOperations,
  executeOperations,
} from "@/server/services/properties/workflows";
import { operationsSchema } from "@/domain/operations/schemas";
import {
  getRequest,
  getRequests,
  getStaffMember,
  getNotice,
  getMyComplaints,
  getMyMaintenanceRequests,
  getMyRequests,
  getMyNotices,
  getMyNoticeUnreadCount,
  getWorkflowSummary,
} from "@/server/repositories/workflows";
import { markMyNotice } from "@/server/services/notifications/tenant-notices";
import {
  uploadDocument,
  downloadDocument,
  scanDocument,
  recordScan,
  getDocuments,
} from "@/server/documents/service";
import { fictionalPdf } from "@/domain/documents/validation";
import { fictionalJpeg, fictionalPng } from "../helpers/document-files";
import { POST as login } from "@/app/api/auth/[...all]/route";
import { POST as workflowPost } from "@/app/api/admin/workflows/route";
import { POST as uploadPost } from "@/app/api/admin/documents/route";
import { GET as downloadGet } from "@/app/api/admin/documents/[id]/route";
import { privateStorage } from "@/server/documents/storage";
const context = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => context.headers }));
let db: ReturnType<typeof publicFixtureDb>,
  propertyId: string,
  actorId: string,
  stayId: string,
  otherStay: string,
  staffId: string,
  adminHeaders: Headers,
  tenantHeaders: Headers;
let foreign: {
  propertyId: string;
  buildingId: string;
  floorId: string;
  roomId: string;
  bedId: string;
  staffId: string;
  stayId: string;
  requestId: string;
  complaintId: string;
  generalId: string;
  noticeId: string;
  documentId: string;
};
let client = 80;
const keys: string[] = [];
const op = (d: Record<string, unknown>) =>
  runOperations({ key: randomUUID(), ...d });
const create = (kind = "MAINTENANCE", extra: Record<string, unknown> = {}) =>
  op({
    action: "request.create",
    kind,
    title: "FICTIONAL test " + kind,
    description: "Test issue",
    category: "OTHER",
    priority: "NORMAL",
    ...extra,
  });
async function auth(alias = "2") {
  const r = await login(
    new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "content-type": "application/json",
        "x-real-ip": `203.0.113.${client}`,
        "x-forwarded-for": `203.0.113.${client++}`,
      },
      body: JSON.stringify({ email: alias, password: alias }),
    }),
    { params: Promise.resolve({ all: ["sign-in", "email"] }) },
  );
  expect(r.status).toBe(200);
  context.headers = new Headers({
    cookie: r.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  });
  return context.headers;
}
async function transition(
  id: string,
  status: string,
  reason = "Fictional resolution",
) {
  const r = await db.operationalRequest.findUniqueOrThrow({ where: { id } });
  return op({
    action: "request.transition",
    id,
    version: r.version,
    status,
    reason,
  });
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
  const a = await db.propertyAdminAssignment.findFirstOrThrow({
    where: { user: { email: "dev-2@example.invalid" } },
  });
  propertyId = a.propertyId;
  actorId = a.userId;
  stayId = (
    await db.tenancy.findFirstOrThrow({
      where: {
        propertyId,
        tenant: { user: { email: "dev-3@example.invalid" } },
      },
    })
  ).id;
  otherStay = (
    await db.tenancy.findFirstOrThrow({
      where: { propertyId, id: { not: stayId } },
    })
  ).id;
  staffId = (
    await db.staffPayee.findFirstOrThrow({
      where: { propertyId, name: "Dev Maintenance Staff" },
    })
  ).id;
  adminHeaders = await auth();
  tenantHeaders = await auth("3");
  context.headers = adminHeaders;
  const p = await db.property.create({
      data: { name: "FOREIGN FICTIONAL", code: randomUUID() },
    }),
    b = await db.building.create({
      data: { propertyId: p.id, code: "X", name: "Foreign building" },
    }),
    f = await db.floor.create({
      data: { buildingId: b.id, number: 1, name: "Foreign floor" },
    }),
    rt = await db.roomType.create({
      data: {
        propertyId: p.id,
        slug: "foreign",
        name: "Foreign",
        sharingCapacity: 1,
      },
    }),
    room = await db.room.create({
      data: { floorId: f.id, roomTypeId: rt.id, name: "X", capacity: 1 },
    }),
    bed = await db.bed.create({
      data: { roomId: room.id, bedCode: "X", status: "VACANT" },
    });
  const staff = await db.staffPayee.create({
    data: { propertyId: p.id, name: "Foreign staff", roleLabel: "Other" },
  });
  const tenant = await db.tenantProfile.findFirstOrThrow({
    where: { user: { email: "dev-3@example.invalid" } },
  });
  const stay = await db.tenancy.create({
    data: { propertyId: p.id, tenantId: tenant.id },
  });
  const trusted = async (d: Record<string, unknown>) =>
    db.$transaction((tx) =>
      executeOperations(
        tx,
        p.id,
        actorId,
        operationsSchema.parse({ ...d, key: randomUUID() }),
      ),
    );
  const r = await trusted({
    action: "request.create",
    kind: "MAINTENANCE",
    title: "FOREIGN",
    description: "Private",
    category: "OTHER",
    priority: "NORMAL",
  });
  const c = await trusted({
    action: "request.create",
    kind: "COMPLAINT",
    title: "FOREIGN",
    description: "Private",
    category: "OTHER",
    priority: "NORMAL",
  });
  const g = await trusted({
    action: "request.create",
    kind: "REQUEST",
    title: "FOREIGN",
    description: "Private",
    category: "OTHER",
    priority: "NORMAL",
  });
  const n = await trusted({
    action: "notice.save",
    title: "FOREIGN",
    body: "Private",
    priority: "GENERAL",
    audience: "ALL_ACTIVE_TENANTS",
  });
  const doc = await db.document.create({
    data: {
      propertyId: p.id,
      provider: "LOCAL_DEVELOPMENT",
      storageKey: randomUUID(),
      filename: "foreign.pdf",
      mediaType: "application/pdf",
      size: 100,
      sha256: "0".repeat(64),
      category: "PROPERTY_DOCUMENT",
      uploadedBy: actorId,
    },
  });
  foreign = {
    propertyId: p.id,
    buildingId: b.id,
    floorId: f.id,
    roomId: room.id,
    bedId: bed.id,
    staffId: staff.id,
    stayId: stay.id,
    requestId: r.id,
    complaintId: c.id,
    generalId: g.id,
    noticeId: n.id,
    documentId: doc.id,
  };
});
afterAll(async () => {
  for (const key of keys) await privateStorage().remove(key);
  if (db) {
    await db.$executeRawUnsafe(
      'TRUNCATE "User", "Property", "PartnerOrganization", "CorporateAccount", "AuditEvent", "RateLimitBucket" CASCADE',
    );
    await db.$disconnect();
  }
  await getDb().$disconnect();
});
it("runs the full maintenance lifecycle, assignment, schedule, priority and retained history", async () => {
  const r = await create("MAINTENANCE", { tenancyId: stayId });
  await op({ action: "request.assign", id: r.id, version: 1, staffId });
  await op({
    action: "request.schedule",
    id: r.id,
    version: 2,
    scheduledAt: new Date(Date.now() + 3600000).toISOString(),
  });
  await op({
    action: "request.priority",
    id: r.id,
    version: 3,
    priority: "URGENT",
  });
  await transition(r.id, "SCHEDULED");
  await transition(r.id, "IN_PROGRESS");
  await transition(r.id, "WAITING");
  await transition(r.id, "IN_PROGRESS");
  await transition(r.id, "RESOLVED");
  await transition(r.id, "CLOSED");
  const detail = await getRequest(r.id, "MAINTENANCE");
  expect(detail.status).toBe("CLOSED");
  expect(detail.completedAt).not.toBeNull();
  expect(detail.events).toHaveLength(10);
  expect(detail.assignedStaff?.id).toBe(staffId);
  await expect(transition(r.id, "IN_PROGRESS")).rejects.toThrow();
  expect(await db.auditEvent.count({ where: { subjectId: r.id } })).toBe(10);
});
it("protects retry keys, concurrent changes and original history", async () => {
  const input = {
    action: "request.create",
    kind: "MAINTENANCE",
    title: "Retry",
    description: "Fixture",
    category: "OTHER",
    priority: "NORMAL",
    key: randomUUID(),
  };
  const [a, b] = await Promise.all([
    runOperations(input),
    runOperations(input),
  ]);
  expect(a.id).toBe(b.id);
  await expect(runOperations({ ...input, title: "Changed" })).rejects.toThrow();
  const results = await Promise.allSettled([
    op({ action: "request.assign", id: a.id, version: 1, staffId }),
    op({ action: "request.priority", id: a.id, version: 1, priority: "HIGH" }),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const event = await db.operationEvent.findFirstOrThrow({
    where: { requestId: a.id },
  });
  await expect(
    db.operationEvent.update({
      where: { id: event.id },
      data: { body: "overwrite" },
    }),
  ).rejects.toThrow();
  await expect(
    db.operationalRequest.delete({ where: { id: a.id } }),
  ).rejects.toThrow();
});
it("requires resolution reasons and a schedule before scheduled status", async () => {
  const r = await create();
  await expect(transition(r.id, "SCHEDULED")).rejects.toThrow(/schedule/i);
  await transition(r.id, "IN_PROGRESS");
  await expect(
    op({
      action: "request.transition",
      id: r.id,
      version: 2,
      status: "RESOLVED",
    }),
  ).rejects.toThrow(/reason/i);
});
it("blocks and deliberately restores a vacant bed without changing occupancy assignments", async () => {
  const state = await db.bedAvailability.findFirstOrThrow({
    where: { propertyId, state: "VACANT" },
  });
  const before = await db.bedAssignment.count();
  const r = await create("MAINTENANCE", { bedId: state.bedId });
  await op({
    action: "request.bed",
    id: r.id,
    version: 1,
    blocked: true,
    reason: "Fictional repair",
  });
  expect(
    (
      await db.bedAvailability.findUniqueOrThrow({
        where: { bedId: state.bedId },
      })
    ).state,
  ).toBe("MAINTENANCE");
  await transition(r.id, "IN_PROGRESS");
  await transition(r.id, "RESOLVED");
  expect(
    (
      await db.bedAvailability.findUniqueOrThrow({
        where: { bedId: state.bedId },
      })
    ).state,
  ).toBe("MAINTENANCE");
  const current = await db.operationalRequest.findUniqueOrThrow({
    where: { id: r.id },
  });
  await op({
    action: "request.bed",
    id: r.id,
    version: current.version,
    blocked: false,
    reason: "Checked and ready",
  });
  expect(
    (
      await db.bedAvailability.findUniqueOrThrow({
        where: { bedId: state.bedId },
      })
    ).state,
  ).toBe("VACANT");
  expect(await db.bedAssignment.count()).toBe(before);
  const occupied = await db.bedAvailability.findFirstOrThrow({
    where: { propertyId, state: "OCCUPIED" },
  });
  const issue = await create("MAINTENANCE", { bedId: occupied.bedId });
  await expect(
    op({
      action: "request.bed",
      id: issue.id,
      version: 1,
      blocked: true,
      reason: "test",
    }),
  ).rejects.toThrow(/vacant/);
});
it("keeps complaint internal notes and another resident's operations out of tenant projections", async () => {
  const a = await create("COMPLAINT", { tenancyId: stayId }),
    b = await create("COMPLAINT", { tenancyId: otherStay }),
    m = await create("MAINTENANCE", { tenancyId: otherStay });
  await op({
    action: "request.comment",
    id: a.id,
    version: 1,
    visibility: "INTERNAL_ONLY",
    body: "PRIVATE_INTERNAL_SENTINEL",
  });
  await op({
    action: "request.comment",
    id: a.id,
    version: 2,
    visibility: "TENANT_VISIBLE",
    body: "We are reviewing this.",
  });
  await transition(a.id, "UNDER_REVIEW");
  await transition(a.id, "RESOLVED");
  await transition(a.id, "CLOSED");
  context.headers = tenantHeaders;
  try {
    const own = await getMyComplaints(1, a.id);
    expect(JSON.stringify(own)).not.toContain("PRIVATE_INTERNAL_SENTINEL");
    expect(JSON.stringify(own)).toContain("We are reviewing");
    await expect(getMyComplaints(1, b.id)).rejects.toThrow();
    await expect(getMyMaintenanceRequests(1, m.id)).rejects.toThrow();
    await expect(getStaffMember(staffId)).rejects.toThrow();
    await expect(getDocuments()).rejects.toThrow();
  } finally {
    context.headers = adminHeaders;
  }
  expect(
    JSON.stringify(
      await db.auditEvent.findMany({ where: { subjectId: a.id } }),
    ),
  ).not.toContain("PRIVATE_INTERNAL_SENTINEL");
});
it("approves room-change requests without changing assignments and completes controlled workflow", async () => {
  const before = await db.bedAssignment.findMany({ orderBy: { id: "asc" } }),
    r = await create("REQUEST", { category: "ROOM_CHANGE", tenancyId: stayId });
  await transition(r.id, "UNDER_REVIEW");
  await transition(r.id, "APPROVED");
  expect(await db.bedAssignment.findMany({ orderBy: { id: "asc" } })).toEqual(
    before,
  );
  await transition(r.id, "IN_PROGRESS");
  await transition(r.id, "COMPLETED");
  await expect(transition(r.id, "APPROVED")).rejects.toThrow();
  context.headers = tenantHeaders;
  try {
    expect((await getMyRequests(1, r.id))[0].status).toBe("COMPLETED");
  } finally {
    context.headers = adminHeaders;
  }
  const rejected = await create("REQUEST");
  await transition(rejected.id, "UNDER_REVIEW");
  await transition(rejected.id, "REJECTED");
});
it("preserves staff salary relationships and historical assignments after deactivation", async () => {
  const r = await create(),
    s = await op({
      action: "staff.save",
      name: "Fictional temporary staff",
      role: "MAINTENANCE",
      employmentStatus: "ACTIVE",
    });
  await op({ action: "request.assign", id: r.id, version: 1, staffId: s.id });
  await op({
    action: "staff.save",
    id: s.id,
    version: 1,
    name: "Fictional temporary staff",
    role: "MAINTENANCE",
    employmentStatus: "INACTIVE",
  });
  expect((await getRequest(r.id, "MAINTENANCE")).assignedStaff?.id).toBe(s.id);
  const next = await create();
  await expect(
    op({ action: "request.assign", id: next.id, version: 1, staffId: s.id }),
  ).rejects.toThrow(/active/);
  const paidStaff = await db.staffPayee.findFirstOrThrow({
    where: { propertyId, salaries: { some: {} } },
    include: { salaries: true },
  });
  await op({
    action: "staff.save",
    id: paidStaff.id,
    version: paidStaff.version,
    name: paidStaff.name,
    role: "CARETAKER",
    employmentStatus: "INACTIVE",
  });
  expect(
    await db.salaryObligation.count({ where: { staffId: paidStaff.id } }),
  ).toBe(paidStaff.salaries.length);
});
it("snapshots room recipients, publishes idempotently, tracks reads individually and archives", async () => {
  const a = await db.bedAssignment.findFirstOrThrow({
    where: { tenancyId: stayId, endsOn: null },
    include: { bed: true },
  });
  const n = await op({
    action: "notice.save",
    title: "Fixture room announcement",
    body: "Plain <script>text</script>",
    priority: "IMPORTANT",
    audience: "ROOM",
    roomId: a.bed.roomId,
    acknowledgementRequired: true,
  });
  const publish = {
    action: "notice.publish",
    key: randomUUID(),
    id: n.id,
    version: 1,
  };
  await Promise.all([runOperations(publish), runOperations(publish)]);
  const recipients = await db.noticeRecipient.findMany({
    where: { noticeId: n.id },
  });
  expect(recipients).toHaveLength(1);
  const count = await db.auditEvent.count({
    where: { subjectId: n.id, action: "NOTICE_PUBLISHED" },
  });
  expect(count).toBe(1);
  context.headers = tenantHeaders;
  try {
    const unread = await getMyNoticeUnreadCount();
    expect((await getMyNotices()).some((r) => r.noticeId === n.id)).toBe(true);
    await markMyNotice({ id: n.id, acknowledge: true });
    expect(await getMyNoticeUnreadCount()).toBe(unread - 1);
    expect(
      (await db.noticeRecipient.findFirstOrThrow({ where: { noticeId: n.id } }))
        .acknowledgedAt,
    ).not.toBeNull();
    await expect(markMyNotice({ id: foreign.noticeId })).rejects.toThrow();
  } finally {
    context.headers = adminHeaders;
  }
  await op({ action: "notice.archive", id: n.id, version: 2 });
  expect((await getNotice(n.id)).status).toBe("ARCHIVED");
  expect(await db.noticeRecipient.count({ where: { noticeId: n.id } })).toBe(1);
});
it.each([
  "requestId",
  "complaintId",
  "generalId",
  "noticeId",
  "staffId",
  "documentId",
] as const)("rejects reading foreign %s", async (key) => {
  if (key === "requestId")
    await expect(getRequest(foreign[key], "MAINTENANCE")).rejects.toThrow();
  if (key === "complaintId")
    await expect(getRequest(foreign[key], "COMPLAINT")).rejects.toThrow();
  if (key === "generalId")
    await expect(getRequest(foreign[key], "REQUEST")).rejects.toThrow();
  if (key === "noticeId")
    await expect(getNotice(foreign[key])).rejects.toThrow();
  if (key === "staffId")
    await expect(getStaffMember(foreign[key])).rejects.toThrow();
  if (key === "documentId")
    await expect(downloadDocument(foreign[key])).rejects.toThrow();
});
it.each(["buildingId", "floorId", "roomId", "bedId", "tenancyId"] as const)(
  "rejects foreign %s at creation",
  async (key) => {
    await expect(
      create("MAINTENANCE", {
        [key]: key === "tenancyId" ? foreign.stayId : foreign[key],
      }),
    ).rejects.toThrow();
  },
);
it("rejects foreign mutations, audiences, document contexts and wrong hierarchy", async () => {
  for (const id of [foreign.requestId, foreign.complaintId, foreign.generalId])
    await expect(
      op({
        action: "request.comment",
        id,
        version: 1,
        body: "tampered",
        visibility: "INTERNAL_ONLY",
      }),
    ).rejects.toThrow();
  await expect(
    op({ action: "notice.publish", id: foreign.noticeId, version: 1 }),
  ).rejects.toThrow();
  const r = await create();
  await expect(
    op({
      action: "request.assign",
      id: r.id,
      version: 1,
      staffId: foreign.staffId,
    }),
  ).rejects.toThrow();
  await expect(
    op({
      action: "staff.save",
      id: foreign.staffId,
      version: 1,
      name: "tampered",
      role: "OTHER",
      employmentStatus: "ACTIVE",
    }),
  ).rejects.toThrow();
  for (const [audience, field] of [
    ["BUILDING", "buildingId"],
    ["FLOOR", "floorId"],
    ["ROOM", "roomId"],
  ] as const)
    await expect(
      op({
        action: "notice.save",
        title: "bad",
        body: "bad",
        priority: "GENERAL",
        audience,
        [field]: foreign[field],
      }),
    ).rejects.toThrow();
  await expect(
    uploadDocument(
      { category: "TENANT_IDENTITY", tenancyId: foreign.stayId },
      { name: "x.pdf", type: "application/pdf", bytes: fictionalPdf },
    ),
  ).rejects.toThrow();
  await expect(getDocuments({ staffId: foreign.staffId })).rejects.toThrow();
  const beds = await db.bed.findMany({
    where: { room: { floor: { building: { propertyId } } } },
    take: 2,
    include: { room: true },
  });
  const other = await db.room.findFirstOrThrow({
    where: { id: { not: beds[0].roomId }, floor: { building: { propertyId } } },
  });
  await expect(
    create("MAINTENANCE", { bedId: beds[0].id, roomId: other.id }),
  ).rejects.toThrow(/belong/);
});
it("serves only scanned documents with safe headers and atomic sensitive-access audit", async () => {
  const d = await uploadDocument(
    { category: "TENANT_IDENTITY", tenancyId: stayId },
    {
      name: "../../fictional.pdf",
      type: "application/pdf",
      bytes: fictionalPdf,
    },
  );
  const row = await db.document.findUniqueOrThrow({ where: { id: d.id } });
  keys.push(row.storageKey);
  expect(row.filename).toBe("fictional.pdf");
  await expect(downloadDocument(d.id)).rejects.toThrow(/not available/);
  process.env.DOCUMENT_SCANNER = "unconfigured";
  expect((await scanDocument(d.id)).status).toBe("PENDING_SCAN");
  process.env.DOCUMENT_SCANNER = "development-fixture";
  expect((await scanDocument(d.id)).status).toBe("AVAILABLE");
  expect((await downloadDocument(d.id)).bytes).toEqual(fictionalPdf);
  const response = await downloadGet(
    new Request("http://localhost:3000/api/admin/documents/" + d.id),
    { params: Promise.resolve({ id: d.id }) },
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("content-disposition")).toContain("attachment");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(
    await db.auditEvent.count({
      where: { subjectId: d.id, action: "DOCUMENT_ACCESSED" },
    }),
  ).toBe(2);
  expect(
    await db.identityVerification.count({
      where: {
        tenantId: (
          await db.tenancy.findUniqueOrThrow({ where: { id: stayId } })
        ).tenantId,
        status: "VERIFIED",
      },
    }),
  ).toBe(0);
  context.headers = new Headers();
  try {
    await expect(downloadDocument(d.id)).rejects.toThrow();
  } finally {
    context.headers = adminHeaders;
  }
});
it.each([
  ["fiction.jpg", "image/jpeg", fictionalJpeg],
  ["fiction.png", "image/png", fictionalPng],
] as const)(
  "accepts a complete %s but does not imply a clean scan",
  async (name, type, bytes) => {
    const d = await uploadDocument(
      { category: "PROPERTY_DOCUMENT" },
      { name, type, bytes },
    );
    keys.push(
      (await db.document.findUniqueOrThrow({ where: { id: d.id } })).storageKey,
    );
    expect((await scanDocument(d.id)).status).toBe("PENDING_SCAN");
    await expect(downloadDocument(d.id)).rejects.toThrow(/not available/);
  },
);
it("audits rejected file attempts without retaining a document", async () => {
  const documents = await db.document.count({ where: { propertyId } });
  const rejected = await db.auditEvent.count({
    where: {
      propertyId,
      action: "DOCUMENT_REJECTED",
      subjectType: "DocumentUpload",
    },
  });
  await expect(
    uploadDocument(
      { category: "PROPERTY_DOCUMENT" },
      {
        name: "private-name.pdf",
        type: "application/pdf",
        bytes: Buffer.from("<html>invalid</html>"),
      },
    ),
  ).rejects.toThrow(/contents do not match/);
  expect(await db.document.count({ where: { propertyId } })).toBe(documents);
  expect(
    await db.auditEvent.count({
      where: {
        propertyId,
        action: "DOCUMENT_REJECTED",
        subjectType: "DocumentUpload",
      },
    }),
  ).toBe(rejected + 1);
  const event = await db.auditEvent.findFirstOrThrow({
    where: {
      propertyId,
      action: "DOCUMENT_REJECTED",
      subjectType: "DocumentUpload",
    },
    orderBy: { createdAt: "desc" },
  });
  expect(JSON.stringify(event)).not.toContain("private-name");
});
it("quarantines infected scanner results and never serves those bytes", async () => {
  const d = await uploadDocument(
    { category: "PROPERTY_DOCUMENT" },
    { name: "fiction.pdf", type: "application/pdf", bytes: fictionalPdf },
  );
  keys.push(
    (await db.document.findUniqueOrThrow({ where: { id: d.id } })).storageKey,
  );
  await db.$transaction((tx) =>
    recordScan(tx, d.id, propertyId, actorId, {
      outcome: "INFECTED",
      provider: "TEST_SCANNER",
    }),
  );
  await expect(downloadDocument(d.id)).rejects.toThrow();
  expect(
    await db.auditEvent.count({
      where: { subjectId: d.id, action: "DOCUMENT_QUARANTINED" },
    }),
  ).toBe(1);
});
it("links finance evidence without rewriting financial values and denies wrong context", async () => {
  const expense = await db.expense.findFirstOrThrow({ where: { propertyId } }),
    bill = await db.bill.findFirstOrThrow({ where: { propertyId } });
  for (const [category, field, id] of [
    ["EXPENSE_RECEIPT", "expenseId", expense.id],
    ["BILL", "billId", bill.id],
  ]) {
    const d = await uploadDocument(
      { category, [field]: id },
      { name: "proof.pdf", type: "application/pdf", bytes: fictionalPdf },
    );
    keys.push(
      (await db.document.findUniqueOrThrow({ where: { id: d.id } })).storageKey,
    );
    expect(
      await db.auditEvent.count({
        where: { subjectId: d.id, action: "FINANCE_ATTACHMENT_LINKED" },
      }),
    ).toBe(1);
  }
  expect(
    (await db.expense.findUniqueOrThrow({ where: { id: expense.id } }))
      .amountPaise,
  ).toBe(expense.amountPaise);
  await expect(
    uploadDocument(
      { category: "PROPERTY_DOCUMENT", expenseId: expense.id },
      { name: "x.pdf", type: "application/pdf", bytes: fictionalPdf },
    ),
  ).rejects.toThrow();
});
it.each(["1", "3", "4", "5"])(
  "denies Admin operations and documents for alias %s",
  async (alias) => {
    await auth(alias);
    try {
      await expect(getRequests("MAINTENANCE")).rejects.toThrow();
      await expect(create()).rejects.toThrow();
      await expect(getDocuments()).rejects.toThrow();
      await expect(getNotice(foreign.noticeId)).rejects.toThrow();
    } finally {
      context.headers = adminHeaders;
    }
  },
);
it("requires strict origin for workflows and uploads", async () => {
  expect(
    (
      await workflowPost(
        new Request("http://localhost:3000/api/admin/workflows", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "https://foreign.invalid",
          },
          body: "{}",
        }),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await uploadPost(
        new Request("http://localhost:3000/api/admin/documents", {
          method: "POST",
          headers: { origin: "https://foreign.invalid" },
        }),
      )
    ).status,
  ).toBe(403);
});
it("rolls back workflow changes if audit insertion fails", async () => {
  const r = await create();
  await db.$executeRawUnsafe(
    "CREATE FUNCTION workflow_test_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test audit failure'; END $$",
  );
  await db.$executeRawUnsafe(
    'CREATE TRIGGER workflow_test_fail BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION workflow_test_audit_failure()',
  );
  try {
    await expect(transition(r.id, "IN_PROGRESS")).rejects.toThrow();
    expect(
      (await db.operationalRequest.findUniqueOrThrow({ where: { id: r.id } }))
        .status,
    ).toBe("OPEN");
    expect(await db.operationEvent.count({ where: { requestId: r.id } })).toBe(
      1,
    );
  } finally {
    await db.$executeRawUnsafe(
      'DROP TRIGGER workflow_test_fail ON "AuditEvent"',
    );
    await db.$executeRawUnsafe("DROP FUNCTION workflow_test_audit_failure()");
  }
});
it("derives dashboard totals and bounds operational pages", async () => {
  const d = await getWorkflowSummary();
  expect(d.counts.find((c) => c.kind === "MAINTENANCE")?._count).toBe(
    await db.operationalRequest.count({
      where: {
        propertyId,
        kind: "MAINTENANCE",
        status: {
          notIn: ["CLOSED", "CANCELLED", "REJECTED", "COMPLETED", "RESOLVED"],
        },
      },
    }),
  );
  expect((await getRequests("MAINTENANCE", { page: "-9" })).page).toBe(1);
  expect(
    (await getRequests("MAINTENANCE", { page: "99999" })).rows.length,
  ).toBeLessThanOrEqual(30);
});
