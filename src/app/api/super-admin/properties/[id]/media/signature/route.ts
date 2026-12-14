import { z } from "zod";
import { getDb } from "@/database/client";
import { AccessError } from "@/server/security/errors";
import {
  errorResponse,
  privateJson,
  requireSameOrigin,
} from "@/server/security/http";
import { consumeLimit } from "@/server/security/rate-limit";
import { requireSuperAdmin } from "@/server/authorization/guards";
import { createPropertyPhotoUploadSignature } from "@/server/services/properties/photo-storage";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    const propertyId = z.uuid().parse((await context.params).id);
    const actor = await requireSuperAdmin();
    const property = await getDb().property.findFirst({
      where: { id: propertyId, ownershipType: "APNASTAY" },
      select: { id: true },
    });
    if (!property) throw new AccessError(404);
    await consumeLimit("owned-photo-signature", actor.id, 30, 3600);
    return privateJson(createPropertyPhotoUploadSignature(propertyId));
  } catch (error) {
    return errorResponse(error);
  }
}
