import { z } from "zod";
import { mediaSchema } from "@/domain/partner/schemas";
import { validateFile } from "@/domain/documents/validation";
import { AccessError, InputError } from "@/server/security/errors";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";
import { getDb } from "@/database/client";
import { requireSuperAdmin } from "@/server/authorization/guards";
import { addOwnedPropertyMedia } from "@/server/services/administration/super-admin";
import {
  removePropertyPhoto,
  savePropertyPhoto,
} from "@/server/services/properties/photo-storage";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  let storageKey: string | null = null;
  try {
    requireSameOrigin(request);
    const propertyId = z.uuid().parse((await context.params).id);
    await requireSuperAdmin();
    const property = await getDb().property.findFirst({
      where: { id: propertyId, ownershipType: "APNASTAY" },
      select: { id: true },
    });
    if (!property) throw new AccessError(404);
    if (request.headers.get("content-type")?.startsWith("application/json"))
      return privateJson(
        await addOwnedPropertyMedia(
          propertyId,
          await readJson(request, mediaSchema),
        ),
        201,
      );

    const body = await request.formData();
    const file = body.get("image");
    if (
      !(file instanceof File) ||
      !["image/jpeg", "image/png"].includes(file.type) ||
      file.size > 10 * 1024 * 1024
    )
      throw new InputError();
    const altText = z
      .string()
      .trim()
      .min(2)
      .max(320)
      .parse(body.get("altText"));
    const category = z
      .enum([
        "EXTERIOR",
        "ROOM",
        "COMMON_AREA",
        "KITCHEN",
        "BATHROOM",
        "AMENITY",
        "OTHER",
      ])
      .parse(body.get("category"));
    const isCover = body.get("isCover") === "on";
    const bytes = Buffer.from(await file.arrayBuffer());
    validateFile(file.name, file.type, bytes);
    storageKey = await savePropertyPhoto(
      propertyId,
      bytes,
      file.type as "image/jpeg" | "image/png",
    );
    const media = await addOwnedPropertyMedia(
      propertyId,
      { storageKey, altText, category, isCover },
      true,
    );
    storageKey = null;
    return privateJson(media, 201);
  } catch (error) {
    if (storageKey)
      await removePropertyPhoto(storageKey, (await context.params).id).catch(
        () => {},
      );
    return errorResponse(error);
  }
}
