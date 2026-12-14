import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { getDb } from "@/database/client";
import { getEnv } from "@/server/config/env";
import type { Prisma } from "@/generated/prisma/client";
import {
  requireAuthenticatedUser,
  requirePropertyAdmin,
} from "@/server/authorization/guards";
import {
  AccessError,
  InputError,
  OperationError,
} from "@/server/security/errors";
import { hashToken } from "@/server/security/tokens";
import {
  admissionInput,
  admissionSettingsInput,
  invitationToken,
  uploadSlots,
} from "@/domain/admission/schema";
import { validateFile } from "@/domain/documents/validation";
import { privateStorage } from "@/server/documents/storage";
import { writeAudit } from "@/server/audit/service";

export async function tenantInvitation(token: string) {
  const row = await getDb().invitation.findFirst({
    where: {
      tokenHash: hashToken(invitationToken.parse(token)),
      consumedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() },
      user: { status: "INVITED" },
    },
    include: {
      user: { select: { name: true, email: true } },
      property: {
        include: {
          admissionSettings: true,
          partnerOrganization: { select: { brandName: true, legalName: true } },
        },
      },
    },
  });
  if (!row || row.email !== row.user.email) throw new InputError();
  return row;
}

export async function authorizeAdmissionProperty(
  propertyId: string,
  edit = false,
  db: Prisma.TransactionClient = getDb(),
) {
  z.uuid().parse(propertyId);
  const actor = await requireAuthenticatedUser();
  const property = await db.property.findUnique({ where: { id: propertyId } });
  if (!property) throw new AccessError(404);
  if (process.env.NODE_ENV === "production" && property.isDevelopmentFixture)
    throw new AccessError(404);
  const current = await db.user.findFirst({
    where: { id: actor.id, status: "ENABLED", emailVerified: true },
  });
  if (!current) throw new AccessError(403);
  if (current.internalRole === "SUPER_ADMIN") return { actor, property };
  if (!edit && current.internalRole === "PROPERTY_ADMIN") {
    const scope = await requirePropertyAdmin();
    const assignment = await db.propertyAdminAssignment.findFirst({
      where: { userId: actor.id, propertyId },
    });
    if (scope.assignedPropertyId === propertyId && assignment)
      return { actor, property };
  }
  if (
    property.partnerOrganizationId &&
    (await db.partnerMembership.findFirst({
      where: {
        userId: actor.id,
        organizationId: property.partnerOrganizationId,
        role: "OWNER",
        organization: {
          status: { not: "SUSPENDED" },
          serviceMode: "MANAGEMENT",
        },
      },
    }))
  )
    return { actor, property };
  throw new AccessError(403);
}

export async function saveAdmissionSettings(
  propertyId: string,
  input: unknown,
) {
  const data = admissionSettingsInput.parse(input);
  return getDb().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Property" WHERE id = ${propertyId} FOR UPDATE`;
    const { actor } = await authorizeAdmissionProperty(propertyId, true, tx);
    const previous = await tx.propertyAdmissionSettings.findUnique({
      where: { propertyId },
    });
    if ((previous?.revision ?? 0) !== data.revision)
      throw new OperationError("Settings changed. Refresh before saving.");
    const values = {
      terms: data.terms,
      ownerName: data.ownerName,
      phone: data.phone,
      email: data.email || null,
    };
    const result = await tx.propertyAdmissionSettings.upsert({
      where: { propertyId },
      create: { propertyId, ...values },
      update: { ...values, revision: { increment: 1 } },
    });
    await writeAudit(tx, {
      action: "PROPERTY_EDITED",
      subjectType: "Property",
      subjectId: propertyId,
      actorId: actor.id,
      propertyId,
    });
    return result;
  });
}

export async function uploadAdmissionImage(form: FormData) {
  const slot = z.enum(uploadSlots).parse(form.get("slot"));
  const owner = slot.startsWith("owner-");
  const invitation = owner
    ? null
    : await tenantInvitation(invitationToken.parse(form.get("token")));
  if (invitation && (invitation.kind !== "TENANT" || !invitation.propertyId))
    throw new AccessError(403);
  const propertyId =
    invitation?.propertyId ?? z.uuid().parse(form.get("propertyId"));
  const authorized = owner
    ? await authorizeAdmissionProperty(propertyId, true)
    : null;
  const userId = invitation?.userId ?? authorized!.actor.id;
  const file = form.get("file");
  if (
    !(file instanceof File) ||
    !["image/png", "image/jpeg"].includes(file.type)
  )
    throw new OperationError("Upload a JPEG or PNG scan, up to 10 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  validateFile(file.name, file.type, bytes);
  // Decode raster pixels and discard metadata and non-image content.
  const isJpeg = file.type === "image/jpeg";
  const mediaType = isJpeg ? "image/jpeg" : "image/png";
  const filename = `${slot}.${isJpeg ? "jpg" : "png"}`;
  let sanitized: Buffer;
  try {
    const image = sharp(bytes, { limitInputPixels: 24000000 }).rotate().resize({
      width: 2600,
      height: 3400,
      fit: "inside",
      withoutEnlargement: true,
    });
    sanitized = await (
      isJpeg
        ? image.jpeg({ quality: 94, chromaSubsampling: "4:4:4" })
        : image.png()
    ).toBuffer();
  } catch {
    throw new OperationError(
      "This scan cannot be read. Choose another JPEG or PNG.",
    );
  }
  const validated = validateFile(filename, mediaType, sanitized);
  const storage = privateStorage();
  const storageKey = await storage.put(validated.storageKey, sanitized);
  try {
    return await getDb().$transaction(async (tx) => {
      if (owner) await authorizeAdmissionProperty(propertyId, true, tx);
      else if (
        !(await tx.invitation.findFirst({
          where: {
            id: invitation!.id,
            consumedAt: null,
            revokedAt: null,
            expiresAt: { gt: new Date() },
            user: { status: "INVITED" },
          },
        }))
      )
        throw new InputError();
      const stay = owner
        ? null
        : await tx.tenancy.findFirst({
            where: { propertyId, tenant: { userId }, lifecycle: "INVITED" },
          });
      if (!owner && !stay) throw new InputError();
      const row = await tx.document.create({
        data: {
          ...validated,
          storageKey,
          provider: storage.provider,
          propertyId,
          uploadedBy: userId,
          tenancyId: stay?.id,
          category:
            slot === "aadhaar"
              ? "TENANT_IDENTITY"
              : slot === "employment"
                ? "TENANT_EMPLOYMENT"
                : owner
                  ? "PROPERTY_DOCUMENT"
                  : "TENANCY_AGREEMENT",
          classification: "SENSITIVE",
          status: "AVAILABLE",
          scanProvider: "RASTER_REENCODE",
          scannedAt: new Date(),
        },
      });
      if (owner) {
        if (
          !(await tx.propertyAdmissionSettings.findUnique({
            where: { propertyId },
          }))
        )
          throw new OperationError(
            "Save the terms and owner details before uploading.",
          );
        await tx.propertyAdmissionSettings.update({
          where: { propertyId },
          data:
            slot === "owner-photo"
              ? { ownerPhotoId: row.id }
              : { ownerSignatureId: row.id },
        });
      }
      await writeAudit(tx, {
        action: "DOCUMENT_UPLOADED",
        subjectType: "Document",
        subjectId: row.id,
        actorId: userId,
        propertyId,
      });
      return { id: row.id };
    });
  } catch (error) {
    await storage.remove(storageKey).catch(() => {});
    throw error;
  }
}

const encryptionKey = () =>
  createHash("sha256")
    .update(`tenant-aadhaar:v1:${getEnv().AUTH_SECRET}`)
    .digest();
export function encryptAadhaar(value: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const bytes = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), bytes]
    .map((b) => b.toString("base64url"))
    .join(".");
}
export function decryptAadhaar(value: string) {
  const [iv, tag, bytes] = value
    .split(".")
    .map((v) => Buffer.from(v, "base64url"));
  const cipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(bytes), cipher.final()]).toString("utf8");
}

export async function completeTenantAdmission(
  tx: Prisma.TransactionClient,
  invitation: { userId: string; propertyId: string | null },
  input: unknown,
) {
  const data = admissionInput.parse(input);
  const propertyId = invitation.propertyId;
  if (!propertyId) throw new InputError();
  await tx.$queryRaw`SELECT id FROM "Property" WHERE id = ${propertyId} FOR UPDATE`;
  const settings = await tx.propertyAdmissionSettings.findUnique({
    where: { propertyId },
  });
  if (!settings || settings.revision !== data.termsRevision)
    throw new OperationError(
      "The PG terms have changed or are not ready. Reload the invitation and read the current terms.",
    );
  const stay = await tx.tenancy.findFirst({
    where: {
      propertyId,
      tenant: { userId: invitation.userId },
      lifecycle: "INVITED",
    },
  });
  if (!stay) throw new InputError();
  for (const [slot, id] of [
    ["photo", data.photoId],
    ["signature", data.signatureId],
    ["aadhaar", data.aadhaarPhotoId],
    ["employment", data.employmentPhotoId],
  ]) {
    if (
      !(await tx.document.findFirst({
        where: {
          id,
          propertyId,
          tenancyId: stay.id,
          uploadedBy: invitation.userId,
          filename: `${slot}.png`,
          status: "AVAILABLE",
        },
      }))
    )
      throw new OperationError(
        "Upload all four required scans using this invitation.",
      );
  }
  const {
    aadhaarNumber,
    photoId,
    signatureId,
    aadhaarPhotoId,
    employmentPhotoId,
    termsRevision,
    agreed,
    ...details
  } = data;
  if (!agreed) throw new InputError();
  await tx.tenantRegistration.create({
    data: {
      tenancyId: stay.id,
      details,
      aadhaarEncrypted: encryptAadhaar(aadhaarNumber),
      photoId,
      signatureId,
      aadhaarPhotoId,
      employmentPhotoId,
      acceptedTerms: settings.terms,
      acceptedRevision: termsRevision,
    },
  });
  await tx.user.update({
    where: { id: invitation.userId },
    data: { name: details.fullName },
  });
  await tx.tenantProfile.update({
    where: { userId: invitation.userId },
    data: {
      phone: details.phone,
      dateOfBirth: new Date(details.dateOfBirth),
      permanentAddress: details.permanentAddress,
      previousAddress: details.previousAddress,
      companyName: details.companyName,
      designation: details.designation,
      officeAddress: details.companyAddress,
      officeContact: details.companyPhone,
    },
  });
  await tx.identityVerification.create({
    data: {
      tenantId: stay.tenantId,
      method: "MANUAL_DOCUMENT",
      provider: "APNASTAY_MANUAL_REVIEW",
      status: "PENDING",
      assurance: "NONE",
      identifierLast4: aadhaarNumber.slice(-4),
      sourceDocumentId: aadhaarPhotoId,
      initiatedAt: new Date(),
    },
  });
}

export async function readAdmissionDocument(id: string, propertyId: string) {
  const row = await getDb().document.findFirst({
    where: {
      id,
      propertyId,
      status: "AVAILABLE",
      scanProvider: "RASTER_REENCODE",
    },
  });
  if (!row) throw new AccessError(404);
  const bytes = await privateStorage(row.provider).get(row.storageKey);
  if (createHash("sha256").update(bytes).digest("hex") !== row.sha256)
    throw new OperationError("Document integrity check failed.");
  return { row, bytes };
}
