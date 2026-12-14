import {
  createPropertyLayout,
  propertyCreationTransactionOptions,
} from "../properties/layout";
import "server-only";
import { z } from "zod";
import { getDb } from "@/database/client";
import { requireSuperAdmin } from "@/server/authorization/guards";
import { AccessError, OperationError } from "@/server/security/errors";
import { writeAudit } from "@/server/audit/service";
import {
  adminAccountActionSchema,
  invitationActionSchema,
  propertyCreateSchema,
  propertyUpdateSchema,
} from "@/domain/super-admin/schemas";
import { mediaSchema } from "@/domain/partner/schemas";
import { newPublicListing } from "../properties/listing";
import { propertyPhotoStored } from "../properties/photo-storage";

async function assertActor(
  tx: import("@/generated/prisma/client").Prisma.TransactionClient,
  actorId: string,
) {
  const actor = await tx.user.findFirst({
    where: {
      id: actorId,
      internalRole: "SUPER_ADMIN",
      status: "ENABLED",
      emailVerified: true,
    },
    select: { id: true },
  });
  if (!actor) throw new AccessError(403);
}

export async function createOwnedProperty(input: unknown) {
  const actor = await requireSuperAdmin();
  const data = propertyCreateSchema.parse(input);
  return getDb().$transaction(async (tx) => {
    await assertActor(tx, actor.id);
    const amenityIds = [...new Set(data.amenityIds)];
    if (
      (await tx.amenity.count({ where: { id: { in: amenityIds } } })) !==
      amenityIds.length
    )
      throw new AccessError(404);
    if (
      await tx.property.findUnique({
        where: { code: data.code },
        select: { id: true },
      })
    )
      throw new OperationError("That property code is already in use.");
    const property = await tx.property.create({
      data: {
        name: data.name,
        code: data.code,
        ownershipType: "APNASTAY",
        addressLine1: data.addressLine1,
        addressLine2: data.addressLine2,
        locality: data.locality,
        city: data.city,
        state: data.state,
        postalCode: data.postalCode,
        locationUrl: data.locationUrl,
        country: "IN",
        showFullAddressPublicly: false,
        layoutConfiguredAt: new Date(),
        publicListing: {
          create: { ...newPublicListing(data), listingStatus: "PUBLISHED" },
        },
        financeSettings: {
          create: {
            timeZone: data.timeZone,
            proration: data.proration,
            dueDay: data.dueDay,
          },
        },
      },
      select: { id: true },
    });
    if (amenityIds.length)
      await tx.propertyAmenity.createMany({
        data: amenityIds.map((amenityId) => ({
          propertyId: property.id,
          amenityId,
        })),
      });
    const building = await tx.building.create({
      data: {
        propertyId: property.id,
        name: data.buildingName,
        code: data.buildingCode,
      },
      select: { id: true },
    });
    await createPropertyLayout(tx, property.id, building.id, data.units, true);
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId: property.id,
      action: "PROPERTY_CREATED",
      subjectType: "Property",
      subjectId: property.id,
      metadata: { publicListing: "published" },
    });
    return property;
  }, propertyCreationTransactionOptions);
}

export async function updateOwnedProperty(id: string, input: unknown) {
  const actor = await requireSuperAdmin();
  const propertyId = z.uuid().parse(id);
  const data = propertyUpdateSchema.parse(input);
  return getDb().$transaction(async (tx) => {
    await assertActor(tx, actor.id);
    const current = await tx.property.findFirst({
      where: {
        id: propertyId,
        ownershipType: "APNASTAY",
        ...(process.env.NODE_ENV === "production"
          ? { isDevelopmentFixture: false }
          : {}),
      },
      select: { id: true },
    });
    if (!current) throw new AccessError(404);
    const property = await tx.property.update({
      where: { id: propertyId },
      data: {
        name: data.name,
        status: data.status,
        addressLine1: data.addressLine1,
        addressLine2: data.addressLine2,
        locality: data.locality,
        city: data.city,
        state: data.state,
        postalCode: data.postalCode,
        locationUrl: data.locationUrl,
        showFullAddressPublicly: data.showFullAddressPublicly,
        financeSettings: {
          upsert: {
            create: {
              timeZone: data.timeZone,
              proration: data.proration,
              dueDay: data.dueDay,
            },
            update: {
              timeZone: data.timeZone,
              proration: data.proration,
              dueDay: data.dueDay,
            },
          },
        },
      },
      select: { id: true },
    });
    if (data.publishListing === true) {
      await tx.publicPropertyListing.upsert({
        where: { propertyId },
        create: {
          propertyId,
          ...newPublicListing(data),
          listingStatus: "PUBLISHED",
        },
        update: { listingStatus: "PUBLISHED" },
      });
    } else if (data.publishListing === false) {
      await tx.publicPropertyListing.updateMany({
        where: { propertyId, listingStatus: "PUBLISHED" },
        data: { listingStatus: "PAUSED" },
      });
    }
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId,
      action: "PROPERTY_EDITED",
      subjectType: "Property",
      subjectId: propertyId,
      metadata:
        data.publishListing === undefined
          ? undefined
          : { publicListing: data.publishListing ? "published" : "hidden" },
    });
    return property;
  });
}

export async function addOwnedPropertyMedia(
  id: string,
  input: unknown,
  verifiedUpload = false,
) {
  const actor = await requireSuperAdmin();
  const propertyId = z.uuid().parse(id);
  const data = mediaSchema.parse(input);
  if (
    !verifiedUpload &&
    !(await propertyPhotoStored(data.storageKey, propertyId))
  )
    throw new OperationError(
      "Upload the image before adding it to the property.",
    );
  return getDb().$transaction(async (tx) => {
    await assertActor(tx, actor.id);
    const property = await tx.property.findFirst({
      where: { id: propertyId, ownershipType: "APNASTAY" },
      select: { id: true },
    });
    if (!property) throw new AccessError(404);
    if (
      await tx.propertyMedia.findFirst({
        where: { propertyId, storageKey: data.storageKey },
        select: { id: true },
      })
    )
      throw new OperationError("This image is already part of the property.");
    if (data.isCover)
      await tx.propertyMedia.updateMany({
        where: { propertyId, isCover: true },
        data: { isCover: false },
      });
    const media = await tx.propertyMedia.create({
      data: { propertyId, ...data, listingStatus: "PUBLISHED" },
      select: { id: true },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId,
      action: "PROPERTY_EDITED",
      subjectType: "Property",
      subjectId: propertyId,
      metadata: { change: "image-added", mediaId: media.id },
    });
    return media;
  });
}

export async function controlPropertyAdmin(id: string, input: unknown) {
  const actor = await requireSuperAdmin();
  const userId = z.uuid().parse(id);
  adminAccountActionSchema.parse(input);
  await getDb().$transaction(async (tx) => {
    await assertActor(tx, actor.id);
    const admin = await tx.user.findFirst({
      where: {
        id: userId,
        internalRole: "PROPERTY_ADMIN",
        status: { in: ["ENABLED", "INVITED"] },
        assignment: {
          property: {
            ownershipType: "APNASTAY",
            ...(process.env.NODE_ENV === "production"
              ? { isDevelopmentFixture: false }
              : {}),
          },
        },
      },
      select: { id: true, assignment: { select: { propertyId: true } } },
    });
    if (!admin?.assignment) throw new AccessError(404);
    await tx.user.update({
      where: { id: userId },
      data: { status: "SUSPENDED" },
    });
    await tx.session.deleteMany({ where: { userId } });
    await tx.invitation.updateMany({
      where: { userId, consumedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId: admin.assignment.propertyId,
      action: "ACCOUNT_SUSPENDED",
      subjectType: "User",
      subjectId: userId,
      metadata: { reason: "operator_action" },
    });
  });
  return { id: userId };
}

export async function cancelAdminInvitation(id: string, input: unknown) {
  const actor = await requireSuperAdmin();
  const invitationId = z.uuid().parse(id);
  invitationActionSchema.parse(input);
  await getDb().$transaction(async (tx) => {
    await assertActor(tx, actor.id);
    const invitation = await tx.invitation.findFirst({
      where: {
        id: invitationId,
        kind: "PROPERTY_ADMIN",
        consumedAt: null,
        revokedAt: null,
        property: {
          ownershipType: "APNASTAY",
          ...(process.env.NODE_ENV === "production"
            ? { isDevelopmentFixture: false }
            : {}),
        },
      },
      select: { id: true, propertyId: true },
    });
    if (!invitation?.propertyId) throw new AccessError(404);
    const changed = await tx.invitation.updateMany({
      where: { id: invitationId, consumedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (changed.count !== 1)
      throw new OperationError("This invitation is no longer active.");
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId: invitation.propertyId,
      action: "INVITATION_CANCELLED",
      subjectType: "Invitation",
      subjectId: invitationId,
    });
  });
  return { id: invitationId };
}
