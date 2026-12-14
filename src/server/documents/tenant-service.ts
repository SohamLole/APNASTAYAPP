import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/database/client";
import { requireTenant } from "@/server/authorization/guards";
import { requireCurrentTenantStay } from "@/server/services/tenants/scope";
import { privateStorage } from "./storage";
import { validateFile } from "@/domain/documents/validation";
import { consumeLimit } from "@/server/security/rate-limit";
import { AccessError, OperationError } from "@/server/security/errors";
import { writeAudit } from "@/server/audit/service";

const uploadInput = z
  .object({
    category: z.enum([
      "TENANT_IDENTITY",
      "TENANT_EMPLOYMENT",
      "MAINTENANCE_ATTACHMENT",
      "COMPLAINT_ATTACHMENT",
      "REQUEST_ATTACHMENT",
    ]),
    requestId: z.uuid().optional(),
  })
  .strict();

export async function uploadTenantDocument(
  input: unknown,
  file: { name: string; type: string; bytes: Uint8Array },
) {
  const auth = await requireTenant();
  const data = uploadInput.parse(input);
  const stay = await requireCurrentTenantStay(getDb(), auth.tenantId);
  await consumeLimit("tenant-document-upload", auth.userId, 40, 3600);
  const attachment = data.category.endsWith("_ATTACHMENT");
  if (attachment !== Boolean(data.requestId))
    throw new OperationError("Choose the related request for an attachment.");
  if (data.requestId) {
    const request = await getDb().operationalRequest.findFirst({
      where: { id: data.requestId, tenancy: { tenantId: auth.tenantId } },
      select: { kind: true },
    });
    if (!request) throw new AccessError(404);
    if (`${request.kind}_ATTACHMENT` !== data.category)
      throw new OperationError("Attachment category must match the request.");
  }
  const storage = privateStorage();
  let validated: ReturnType<typeof validateFile>;
  try {
    validated = validateFile(file.name, file.type, file.bytes);
  } catch (error) {
    if (error instanceof OperationError)
      await getDb().$transaction((tx) =>
        writeAudit(tx, {
          action: "DOCUMENT_REJECTED",
          subjectType: "DocumentUpload",
          subjectId: randomUUID(),
          actorId: auth.userId,
          propertyId: stay.propertyId,
        }),
      );
    throw error;
  }
  const storageKey = await storage.put(validated.storageKey, file.bytes);
  try {
    return await getDb().$transaction(async (tx) => {
      await requireCurrentTenantStay(tx, auth.tenantId);
      const row = await tx.document.create({
        data: {
          ...validated,
          storageKey,
          propertyId: stay.propertyId,
          provider: storage.provider,
          uploadedBy: auth.userId,
          category: data.category,
          classification:
            data.category === "TENANT_IDENTITY" ||
            data.category === "COMPLAINT_ATTACHMENT"
              ? "SENSITIVE"
              : "PRIVATE",
          tenancyId: attachment ? null : stay.id,
          requestId: data.requestId ?? null,
        },
      });
      if (data.category === "TENANT_IDENTITY") {
        const verification = await tx.identityVerification.create({
          data: {
            tenantId: auth.tenantId,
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
          actorId: auth.userId,
          propertyId: stay.propertyId,
        });
      }
      await writeAudit(tx, {
        action: "DOCUMENT_UPLOADED",
        subjectType: "Document",
        subjectId: row.id,
        actorId: auth.userId,
        propertyId: stay.propertyId,
      });
      return { id: row.id, status: row.status };
    });
  } catch (error) {
    await storage.remove(storageKey).catch(() => {});
    throw error;
  }
}

export async function downloadTenantDocument(id: string) {
  if (!z.uuid().safeParse(id).success) throw new AccessError(404);
  const auth = await requireTenant();
  await consumeLimit("tenant-document-download", auth.userId, 120, 3600);
  return getDb().$transaction(async (tx) => {
    const row = await tx.document.findFirst({
      where: {
        id,
        OR: [
          { tenancy: { tenantId: auth.tenantId } },
          { request: { tenancy: { tenantId: auth.tenantId } } },
        ],
      },
    });
    if (!row) throw new AccessError(404);
    if (row.status !== "AVAILABLE")
      throw new OperationError(
        "This document is not available for download yet.",
      );
    const bytes = await privateStorage(row.provider).get(row.storageKey);
    if (createHash("sha256").update(bytes).digest("hex") !== row.sha256)
      throw new OperationError("Stored file integrity check failed.");
    await writeAudit(tx, {
      action: "DOCUMENT_ACCESSED",
      subjectType: "Document",
      subjectId: row.id,
      actorId: auth.userId,
      propertyId: row.propertyId,
    });
    return { bytes, filename: row.filename, mediaType: row.mediaType };
  });
}
