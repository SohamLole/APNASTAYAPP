import "server-only";
import { developmentLoginEnabled } from "@/server/auth/development";
import { executeOperations, type Tx } from "../properties/workflows";
import { operationsSchema } from "@/domain/operations/schemas";
import { fictionalPdf, validateFile } from "@/domain/documents/validation";
import { localDocumentStorage } from "@/server/documents/storage";
export async function seedPropertyWorkflows(
  tx: Tx,
  id: (key: string) => string,
) {
  if (!developmentLoginEnabled())
    throw new Error("Development fixtures unavailable.");
  const propertyId = id("property-0"),
    actorId = id("user-2"),
    key = id("operations-fixture-v1");
  if (
    await tx.operationCommand.findUnique({
      where: { propertyId_key: { propertyId, key } },
    })
  )
    return;
  const run = (name: string, data: Record<string, unknown>) =>
    executeOperations(
      tx,
      propertyId,
      actorId,
      operationsSchema.parse({ ...data, key: id("ops-" + name) }),
    );
  for (const [name, role] of [
    ["Dev Caretaker", "CARETAKER"],
    ["Dev Housekeeping", "HOUSEKEEPING"],
    ["Dev Maintenance Staff", "MAINTENANCE"],
    ["Dev Security Staff", "SECURITY"],
  ]) {
    await run(name, {
      action: "staff.save",
      name,
      role,
      employmentStatus: "ACTIVE",
      notes: "Fictional development staff record",
    });
  }
  const staff = await tx.staffPayee.findFirstOrThrow({
    where: { propertyId, name: "Dev Maintenance Staff" },
  });
  for (const [name, kind, category] of [
    ["Open plumbing issue", "MAINTENANCE", "PLUMBING"],
    ["Scheduled appliance issue", "MAINTENANCE", "APPLIANCE"],
    ["Resolved common-area issue", "MAINTENANCE", "COMMON_AREA"],
    ["Fictional cleanliness complaint", "COMPLAINT", "CLEANLINESS"],
    ["Room change request", "REQUEST", "ROOM_CHANGE"],
    ["Document request", "REQUEST", "DOCUMENT"],
  ] as const) {
    const row = await run(name, {
      action: "request.create",
      kind,
      category,
      title: "DEV " + name,
      description:
        "Fictional development example. No real resident information.",
      priority: "NORMAL",
      ...(kind === "MAINTENANCE"
        ? { roomId: id("room-0") }
        : { tenancyId: id("tenancy") }),
    });
    if (name === "Scheduled appliance issue") {
      await run(name + "assign", {
        action: "request.assign",
        id: row.id,
        version: 1,
        staffId: staff.id,
      });
      await run(name + "schedule", {
        action: "request.schedule",
        id: row.id,
        version: 2,
        scheduledAt: new Date(Date.now() + 3600000).toISOString(),
      });
      await run(name + "state", {
        action: "request.transition",
        id: row.id,
        version: 3,
        status: "SCHEDULED",
      });
    } else if (name === "Resolved common-area issue") {
      await run(name + "start", {
        action: "request.transition",
        id: row.id,
        version: 1,
        status: "IN_PROGRESS",
      });
      await run(name + "resolve", {
        action: "request.transition",
        id: row.id,
        version: 2,
        status: "RESOLVED",
        reason: "Fictional repair completed.",
      });
    }
  }
  for (const building of [false, true]) {
    const n = await run("notice-" + building, {
      action: "notice.save",
      title: building ? "DEV Building notice" : "DEV Welcome notice",
      body: "Fictional property announcement for development.",
      priority: building ? "IMPORTANT" : "GENERAL",
      audience: building ? "BUILDING" : "ALL_ACTIVE_TENANTS",
      ...(building ? { buildingId: id("building-0") } : {}),
    });
    await run("publish-" + building, {
      action: "notice.publish",
      id: n.id,
      version: 1,
    });
  }
  const storage = localDocumentStorage(),
    v = validateFile(
      "fictional-property-note.pdf",
      "application/pdf",
      fictionalPdf,
    ),
    storageKey = id("operations-fictional-document-" + v.sha256);
  try {
    await storage.put(storageKey, fictionalPdf);
  } catch (e) {
    if (!(e && typeof e === "object" && "code" in e && e.code === "EEXIST"))
      throw e;
    const existing = await storage.get(storageKey);
    if (!Buffer.from(existing).equals(fictionalPdf))
      throw new Error("Fixture file mismatch.");
  }
  await tx.document.create({
    data: {
      ...v,
      storageKey,
      propertyId,
      uploadedBy: actorId,
      provider: storage.provider,
      category: "PROPERTY_DOCUMENT",
      status: "PENDING_SCAN",
    },
  });
  await tx.operationCommand.create({
    data: {
      propertyId,
      actorId,
      key,
      fingerprint: "fictional-operations-v1",
      result: { seeded: true },
    },
  });
}
