import "server-only";
import { z } from "zod";
import { requirePropertyAdmin } from "@/server/authorization/guards";
import { adminTransaction } from "@/server/services/administration/property-transaction";
import { consumeLimit } from "@/server/security/rate-limit";
import { AccessError, OperationError } from "@/server/security/errors";
import { writeAudit } from "@/server/audit/service";

const inputSchema = z
  .object({
    documentId: z.uuid(),
    decision: z.enum(["APPROVE", "REJECT"]),
    reason: z
      .enum(["DOCUMENT_UNREADABLE", "DETAILS_MISMATCH", "UNSUPPORTED_DOCUMENT"])
      .optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.decision === "REJECT" && !value.reason)
      context.addIssue({ code: "custom", message: "Choose a review reason." });
    if (value.decision === "APPROVE" && value.reason)
      context.addIssue({
        code: "custom",
        message: "Approval has no failure reason.",
      });
  });

export async function completeManualIdentityReview(input: unknown) {
  const data = inputSchema.parse(input);
  const scope = await requirePropertyAdmin();
  await consumeLimit("identity-manual-review", scope.userId, 80, 3600);
  return adminTransaction(scope, async (tx, propertyId) => {
    const document = await tx.document.findFirst({
      where: {
        id: data.documentId,
        propertyId,
        category: "TENANT_IDENTITY",
        status: "AVAILABLE",
        tenancy: { propertyId },
      },
      select: {
        id: true,
        tenancy: { select: { tenantId: true } },
        identityVerification: { select: { id: true, status: true } },
      },
    });
    if (!document?.tenancy) throw new AccessError(404);
    if (
      document.identityVerification &&
      document.identityVerification.status !== "PENDING"
    )
      throw new OperationError("This document has already been reviewed.");
    const approved = data.decision === "APPROVE";
    const result = {
      status: approved ? ("MANUALLY_REVIEWED" as const) : ("FAILED" as const),
      assurance: approved ? ("MANUAL_REVIEW" as const) : ("NONE" as const),
      failureCode: approved ? null : data.reason,
      verifiedAt: approved ? new Date() : null,
    };
    const verification = await tx.identityVerification.upsert({
      where: { sourceDocumentId: document.id },
      update: result,
      create: {
        tenantId: document.tenancy.tenantId,
        method: "MANUAL_DOCUMENT",
        provider: "APNASTAY_MANUAL_REVIEW",
        sourceDocumentId: document.id,
        ...result,
        initiatedAt: new Date(),
      },
    });
    await writeAudit(tx, {
      action: "IDENTITY_MANUAL_REVIEW_COMPLETED",
      subjectType: "IdentityVerification",
      subjectId: verification.id,
      actorId: scope.userId,
      propertyId,
    });
    return { id: verification.id, status: verification.status };
  });
}
