import { z } from "zod";
import { getDb } from "@/database/client";
import {
  authorizeAdmissionProperty,
  readAdmissionDocument,
} from "@/server/services/admissions/tenant-admission";
import { errorResponse } from "@/server/security/http";
import { AccessError } from "@/server/security/errors";
import { writeAudit } from "@/server/audit/service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const id = z.uuid().parse((await context.params).id);
    const document = await getDb().document.findUnique({
      where: { id },
      select: { propertyId: true },
    });
    if (!document) throw new AccessError(404);
    const { actor } = await authorizeAdmissionProperty(document.propertyId);
    const { row, bytes } = await readAdmissionDocument(id, document.propertyId);
    await getDb().$transaction((tx) =>
      writeAudit(tx, {
        action: "DOCUMENT_ACCESSED",
        subjectType: "Document",
        subjectId: id,
        actorId: actor.id,
        propertyId: row.propertyId,
      }),
    );
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": row.mediaType,
        "Cache-Control": "no-store",
        "Content-Disposition": `inline; filename="${row.filename}"`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
