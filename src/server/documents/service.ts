import "server-only";
import { getDb } from "@/database/client";
import { z } from "zod";
import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { requirePropertyAdmin } from "@/server/authorization/guards";
import { adminTransaction } from "@/server/services/administration/property-transaction";
import { writeAudit } from "@/server/audit/service";
import { consumeLimit } from "@/server/security/rate-limit";
import { AccessError, OperationError } from "@/server/security/errors";
import { documentInput, type DocumentInput } from "@/domain/operations/schemas";
import { validateFile } from "@/domain/documents/validation";
import { privateStorage } from "./storage";
import { malwareScanner, type ScanResult } from "./scanner";
import { filters, type Params } from "@/server/repositories/workflows";
export const documentSelect = {
  id: true,
  filename: true,
  mediaType: true,
  size: true,
  category: true,
  classification: true,
  status: true,
  scanProvider: true,
  createdAt: true,
  tenancyId: true,
  requestId: true,
  expenseId: true,
  billId: true,
  staffId: true,
  salaryId: true,
  identityVerification: { select: { id: true, status: true } },
} satisfies Prisma.DocumentSelect;
export async function authorizeContext(
  tx: Prisma.TransactionClient,
  propertyId: string,
  d: DocumentInput,
) {
  const contexts = [
    "tenancyId",
    "requestId",
    "expenseId",
    "billId",
    "staffId",
    "salaryId",
  ] as const;
  const active = contexts.filter((k) => d[k]);
  const required =
    d.category.startsWith("TENANT_") || d.category === "TENANCY_AGREEMENT"
      ? "tenancyId"
      : d.category.endsWith("_ATTACHMENT")
        ? "requestId"
        : d.category === "BILL"
          ? "billId"
          : d.category === "EXPENSE_RECEIPT"
            ? "expenseId"
            : d.category === "STAFF_DOCUMENT"
              ? "staffId"
              : d.category === "SALARY_PROOF"
                ? "salaryId"
                : null;
  if (
    required
      ? active.length !== 1 || active[0] !== required
      : active.length !== 0
  )
    throw new OperationError("Choose the matching document context.");
  if (
    d.tenancyId &&
    !(await tx.tenancy.findFirst({ where: { id: d.tenancyId, propertyId } }))
  )
    throw new AccessError(404);
  if (d.requestId) {
    const r = await tx.operationalRequest.findFirst({
      where: { id: d.requestId, propertyId },
    });
    if (!r) throw new AccessError(404);
    if (d.category !== r.kind + "_ATTACHMENT")
      throw new OperationError("Attachment category must match the request.");
  }
  if (
    d.expenseId &&
    !(await tx.expense.findFirst({ where: { id: d.expenseId, propertyId } }))
  )
    throw new AccessError(404);
  if (
    d.billId &&
    !(await tx.bill.findFirst({ where: { id: d.billId, propertyId } }))
  )
    throw new AccessError(404);
  if (
    d.staffId &&
    !(await tx.staffPayee.findFirst({ where: { id: d.staffId, propertyId } }))
  )
    throw new AccessError(404);
  if (
    d.salaryId &&
    !(await tx.salaryObligation.findFirst({
      where: { id: d.salaryId, propertyId },
    }))
  )
    throw new AccessError(404);
}
export async function uploadDocument(
  input: unknown,
  file: { name: string; type: string; bytes: Uint8Array },
) {
  const scope = await requirePropertyAdmin(),
    d = documentInput.parse(input),
    storage = privateStorage();
  await consumeLimit("document-upload", scope.userId, 80, 3600);
  // Authorize context before persisting any bytes, then recheck inside the posting transaction.
  await adminTransaction(scope, (tx, p) => authorizeContext(tx, p, d));
  let v: ReturnType<typeof validateFile>;
  try {
    v = validateFile(file.name, file.type, file.bytes);
  } catch (error) {
    if (error instanceof OperationError)
      await adminTransaction(scope, (tx, propertyId) =>
        writeAudit(tx, {
          action: "DOCUMENT_REJECTED",
          subjectType: "DocumentUpload",
          subjectId: randomUUID(),
          actorId: scope.userId,
          propertyId,
        }),
      );
    throw error;
  }
  const storageKey = await storage.put(v.storageKey, file.bytes);
  try {
    return await adminTransaction(scope, async (tx, propertyId) => {
      await authorizeContext(tx, propertyId, d);
      const row = await tx.document.create({
        data: {
          ...d,
          ...v,
          storageKey,
          propertyId,
          provider: storage.provider,
          uploadedBy: scope.userId,
          classification: [
            "TENANT_IDENTITY",
            "TENANT_EMPLOYMENT",
            "TENANCY_AGREEMENT",
            "COMPLAINT_ATTACHMENT",
            "STAFF_DOCUMENT",
          ].includes(d.category)
            ? "SENSITIVE"
            : "PRIVATE",
        },
      });
      if (d.category === "TENANT_IDENTITY" && d.tenancyId) {
        const tenancy = await tx.tenancy.findUniqueOrThrow({
          where: { id: d.tenancyId },
          select: { tenantId: true },
        });
        const verification = await tx.identityVerification.create({
          data: {
            tenantId: tenancy.tenantId,
            method: "MANUAL_DOCUMENT",
            provider: "APNASTAY_MANUAL_REVIEW",
            status: "PENDING",
            assurance: "NONE",
            sourceDocumentId: row.id,
            initiatedAt: new Date(),
          },
        });
        await writeAudit(tx, {
          action: "IDENTITY_VERIFICATION_STARTED",
          subjectType: "IdentityVerification",
          subjectId: verification.id,
          actorId: scope.userId,
          propertyId,
        });
      }
      await writeAudit(tx, {
        action: "DOCUMENT_UPLOADED",
        subjectType: "Document",
        subjectId: row.id,
        actorId: scope.userId,
        propertyId,
      });
      if (d.expenseId || d.billId || d.salaryId)
        await writeAudit(tx, {
          action: "FINANCE_ATTACHMENT_LINKED",
          subjectType: "Document",
          subjectId: row.id,
          actorId: scope.userId,
          propertyId,
        });
      return { id: row.id, status: row.status };
    });
  } catch (e) {
    await storage.remove(storageKey).catch(() => {});
    throw e;
  }
}
export async function recordScan(
  tx: Prisma.TransactionClient,
  id: string,
  propertyId: string,
  actorId: string,
  result: ScanResult,
) {
  const row = await tx.document.findFirst({ where: { id, propertyId } });
  if (!row) throw new AccessError(404);
  if (row.status !== "PENDING_SCAN") return { id: row.id, status: row.status };
  if (result.outcome === "PENDING") return { id: row.id, status: row.status };
  const status = result.outcome === "INFECTED" ? "QUARANTINED" : "AVAILABLE";
  await tx.document.update({
    where: { id },
    data: { status, scanProvider: result.provider, scannedAt: new Date() },
  });
  if (status === "QUARANTINED") {
    const verification = await tx.identityVerification.findUnique({
      where: { sourceDocumentId: id },
      select: { id: true, status: true },
    });
    if (verification?.status === "PENDING") {
      await tx.identityVerification.update({
        where: { id: verification.id },
        data: {
          status: "FAILED",
          assurance: "NONE",
          failureCode: "DOCUMENT_REJECTED",
        },
      });
      await writeAudit(tx, {
        action: "IDENTITY_VERIFICATION_FAILED",
        subjectType: "IdentityVerification",
        subjectId: verification.id,
        actorId,
        propertyId,
      });
    }
  }
  await writeAudit(tx, {
    action:
      status === "QUARANTINED" ? "DOCUMENT_QUARANTINED" : "DOCUMENT_SCANNED",
    subjectType: "Document",
    subjectId: id,
    actorId,
    propertyId,
  });
  return { id, status };
}
export async function scanDocument(id: string) {
  z.uuid().parse(id);
  const scope = await requirePropertyAdmin();
  await consumeLimit("document-scan", scope.userId, 80, 3600);
  const row = await getDb().document.findFirst({
    where: { id, propertyId: scope.assignedPropertyId },
  });
  if (!row) throw new AccessError(404);
  if (row.status !== "PENDING_SCAN") return { id, status: row.status };
  const bytes = await privateStorage(row.provider).get(row.storageKey);
  if (createHash("sha256").update(bytes).digest("hex") !== row.sha256)
    throw new OperationError("Stored file integrity check failed.");
  const result = await malwareScanner().scan(bytes);
  return adminTransaction(scope, (tx, p) =>
    recordScan(tx, id, p, scope.userId, result),
  );
}
export async function getDocuments(p: Params = {}) {
  const { assignedPropertyId: propertyId } = await requirePropertyAdmin(),
    f = filters(p);
  const where: Prisma.DocumentWhereInput = {
    propertyId,
    ...(f.q ? { filename: { contains: f.q, mode: "insensitive" } } : {}),
  };
  for (const key of [
    "tenancyId",
    "requestId",
    "expenseId",
    "billId",
    "staffId",
    "salaryId",
  ] as const)
    if (p[key]) {
      if (!z.uuid().safeParse(p[key]).success) throw new AccessError(404);
      where[key] = String(p[key]);
    }
  const contextKeys = [
    "tenancyId",
    "requestId",
    "expenseId",
    "billId",
    "staffId",
    "salaryId",
  ] as const;
  for (const key of contextKeys) {
    const id = typeof p[key] === "string" ? (p[key] as string) : null;
    if (!id) continue;
    const db = getDb();
    const exists =
      key === "tenancyId"
        ? await db.tenancy.count({ where: { id, propertyId } })
        : key === "requestId"
          ? await db.operationalRequest.count({ where: { id, propertyId } })
          : key === "expenseId"
            ? await db.expense.count({ where: { id, propertyId } })
            : key === "billId"
              ? await db.bill.count({ where: { id, propertyId } })
              : key === "staffId"
                ? await db.staffPayee.count({ where: { id, propertyId } })
                : await db.salaryObligation.count({
                    where: { id, propertyId },
                  });
    if (!exists) throw new AccessError(404);
  }
  const [rows, count] = await getDb().$transaction([
    getDb().document.findMany({
      where,
      select: documentSelect,
      orderBy: { createdAt: "desc" },
      take: 30,
      skip: (f.page - 1) * 30,
    }),
    getDb().document.count({ where }),
  ]);
  return { rows, count, ...f };
}
export async function downloadDocument(id: string) {
  if (!z.uuid().safeParse(id).success) throw new AccessError(404);
  const scope = await requirePropertyAdmin();
  await consumeLimit("document-download", scope.userId, 240, 3600);
  return adminTransaction(scope, async (tx, propertyId) => {
    const row = await tx.document.findFirst({ where: { id, propertyId } });
    if (!row) throw new AccessError(404);
    await authorizeContext(
      tx,
      propertyId,
      documentInput.parse({
        category: row.category,
        tenancyId: row.tenancyId,
        requestId: row.requestId,
        expenseId: row.expenseId,
        billId: row.billId,
        staffId: row.staffId,
        salaryId: row.salaryId,
      }),
    );
    if (row.status !== "AVAILABLE")
      throw new OperationError(
        "This document is not available. Pending, quarantined, rejected and archived files cannot be downloaded.",
      );
    const bytes = await privateStorage(row.provider).get(row.storageKey);
    if (createHash("sha256").update(bytes).digest("hex") !== row.sha256)
      throw new OperationError("Stored file integrity check failed.");
    await writeAudit(tx, {
      action: "DOCUMENT_ACCESSED",
      subjectType: "Document",
      subjectId: id,
      actorId: scope.userId,
      propertyId,
    });
    return { bytes, filename: row.filename, mediaType: row.mediaType };
  });
}
