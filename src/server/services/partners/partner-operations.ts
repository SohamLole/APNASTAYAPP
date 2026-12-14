import {
  createPropertyLayout,
  propertyCreationTransactionOptions,
} from "../properties/layout";
import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/database/client";
import { AccessError, OperationError } from "@/server/security/errors";
import { createToken, hashToken } from "@/server/security/tokens";
import { consumeLimit } from "@/server/security/rate-limit";
import { requireAuthenticatedUser } from "@/server/authorization/guards";
import { writeAudit } from "@/server/audit/service";
import { emailDelivery } from "../notifications/email";
import { partnerActor, assertPartner, assertPartnerProperty } from "./scope";
import { lockPartner, subscriptionEligible } from "./subscriptions";
import { newPublicListing } from "../properties/listing";
import {
  propertyPhotoStored,
  removePropertyPhoto,
} from "../properties/photo-storage";
import type { Prisma } from "@/generated/prisma/client";
import {
  partnerRegistrationSchema,
  organizationSchema,
  partnerPropertySchema,
  partnerPropertyCreateSchema,
  partnerLayoutUnitSchema,
  partnerRoomPricingSchema,
  listingSchema,
  offeringSchema,
  amenitySchema,
  ruleSchema,
  mediaSchema,
  memberInviteSchema,
  partnerAdminInviteSchema,
  partnerSettingsSchema,
} from "@/domain/partner/schemas";

export async function registerPartner(input: unknown) {
  const data = partnerRegistrationSchema.parse(input);
  await consumeLimit("partner-register", data.email, 3, 3600);
  const token = createToken();
  const invitation = await getDb().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${data.email}))`;
    const existing = await tx.user.findUnique({
      where: { email: data.email },
      select: {
        id: true,
        status: true,
        internalRole: true,
        emailVerified: true,
        accounts: { select: { id: true }, take: 1 },
        invitations: {
          where: { kind: "PARTNER_REGISTRATION", consumedAt: null },
          select: { id: true },
          take: 1,
        },
      },
    });
    if (existing) {
      if (
        existing.status !== "INVITED" ||
        existing.internalRole !== "NONE" ||
        existing.emailVerified ||
        existing.accounts.length ||
        !existing.invitations.length
      )
        return null;
      const renewed = await tx.invitation.update({
        where: { id: existing.invitations[0].id },
        data: {
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + 86400000),
          revokedAt: null,
          partnerServiceMode: data.serviceMode,
        },
      });
      return renewed;
    }
    const user = await tx.user.create({
      data: {
        name: data.name,
        email: data.email,
        internalRole: "NONE",
        status: "INVITED",
      },
    });
    const created = await tx.invitation.create({
      data: {
        kind: "PARTNER_REGISTRATION",
        partnerServiceMode: data.serviceMode,
        userId: user.id,
        email: data.email,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    await writeAudit(tx, {
      actorId: user.id,
      action: "PARTNER_REGISTERED",
      subjectType: "User",
      subjectId: user.id,
    });
    return created;
  });
  if (invitation) {
    try {
      await emailDelivery().sendActivation(data.email, token, "partner");
    } catch {
      await getDb().invitation.updateMany({
        where: { id: invitation.id, tokenHash: hashToken(token) },
        data: { revokedAt: new Date() },
      });
      throw new OperationError(
        "Verification email could not be delivered. Please try again later.",
      );
    }
  }
  return { ok: true };
}

export async function createPartnerOrganization(input: unknown) {
  const actor = await requireAuthenticatedUser();
  const data = organizationSchema.parse(input);
  return getDb().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${actor.id}))`;
    const user = await tx.user.findUnique({
      where: { id: actor.id },
      select: {
        internalRole: true,
        tenantProfile: true,
        corporateMemberships: { select: { id: true }, take: 1 },
        partnerMemberships: { select: { id: true }, take: 1 },
        invitations: {
          where: { kind: "PARTNER_REGISTRATION", consumedAt: { not: null } },
          select: { partnerServiceMode: true },
          orderBy: { consumedAt: "desc" },
          take: 1,
        },
      },
    });
    if (
      !user ||
      user.internalRole !== "NONE" ||
      user.tenantProfile ||
      user.corporateMemberships.length ||
      user.partnerMemberships.length ||
      !user.invitations.length
    )
      throw new AccessError(403);
    const org = await tx.partnerOrganization.create({
      data: {
        ...data,
        serviceMode: user.invitations[0].partnerServiceMode ?? "MANAGEMENT",
        status: "ONBOARDING",
        memberships: { create: { userId: actor.id, role: "OWNER" } },
      },
      select: { id: true },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "PARTNER_ORGANIZATION_CREATED",
      subjectType: "PartnerOrganization",
      subjectId: org.id,
    });
    return org;
  });
}

export async function updatePartnerOrganization(input: unknown) {
  const actor = await partnerActor("OWNER");
  const data = organizationSchema.parse(input);
  return getDb().$transaction(async (tx) => {
    const organizationId = await assertPartner(tx, actor.id, "OWNER");
    const org = await tx.partnerOrganization.update({
      where: { id: organizationId },
      data,
      select: { id: true },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "PARTNER_ORGANIZATION_UPDATED",
      subjectType: "PartnerOrganization",
      subjectId: org.id,
    });
    return org;
  });
}

function publishedPartnerListingCount(
  tx: Prisma.TransactionClient,
  organizationId: string,
) {
  return tx.publicPropertyListing.count({
    where: {
      listingStatus: "PUBLISHED",
      property: {
        ownershipType: "PARTNER",
        partnerOrganizationId: organizationId,
      },
    },
  });
}

export async function createPartnerProperty(input: unknown) {
  const actor = await partnerActor("OWNER");
  const data = partnerPropertyCreateSchema.parse(input);
  const listedBeds = data.units.reduce(
    (total, unit) => total + unit.bedCodes.length,
    0,
  );
  if (actor.serviceMode === "LISTING_ONLY" && listedBeds > 10000)
    throw new OperationError("A PG can list up to 10,000 beds.");
  return getDb().$transaction(async (tx) => {
    const organizationId = await assertPartner(tx, actor.id, "OWNER");
    const { buildingName, buildingCode, units, amenityIds, ...propertyData } =
      data;
    const uniqueAmenityIds = [...new Set(amenityIds)];
    if (
      (await tx.amenity.count({
        where: { id: { in: uniqueAmenityIds } },
      })) !== uniqueAmenityIds.length
    )
      throw new AccessError(404);
    await lockPartner(tx, organizationId);
    const subscription = await tx.partnerSubscription.findUnique({
      where: { organizationId, organization: { status: "ACTIVE" } },
      include: { plan: { select: { publishedListingLimit: true } } },
    });
    const publish =
      propertyData.status === "ACTIVE" &&
      subscription &&
      subscriptionEligible(subscription) &&
      (await publishedPartnerListingCount(tx, organizationId)) <
        subscription.plan.publishedListingLimit;
    const property = await tx.property.create({
      data: {
        ...propertyData,
        subscriptionTenantLimit:
          actor.serviceMode === "LISTING_ONLY"
            ? listedBeds
            : propertyData.subscriptionTenantLimit,
        code: `PARTNER-${randomUUID().replaceAll("-", "").slice(0, 20).toUpperCase()}`,
        ownershipType: "PARTNER",
        partnerOrganizationId: organizationId,
        layoutConfiguredAt: new Date(),
        publicListing: {
          create: {
            ...newPublicListing(propertyData),
            listingStatus: publish ? "PUBLISHED" : "DRAFT",
          },
        },
      },
      select: { id: true },
    });
    if (uniqueAmenityIds.length)
      await tx.propertyAmenity.createMany({
        data: uniqueAmenityIds.map((amenityId) => ({
          propertyId: property.id,
          amenityId,
        })),
      });
    const building = await tx.building.create({
      data: {
        propertyId: property.id,
        name: buildingName,
        code: buildingCode,
      },
      select: { id: true },
    });
    await createPropertyLayout(tx, property.id, building.id, units, true);
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId: property.id,
      action: "PARTNER_PROPERTY_CREATED",
      subjectType: "Property",
      subjectId: property.id,
      metadata: { publicListing: publish ? "published" : "hidden" },
    });
    return property;
  }, propertyCreationTransactionOptions);
}

export async function setListingBedAvailability(id: string, input: unknown) {
  const actor = await partnerActor("OWNER");
  if (actor.serviceMode !== "LISTING_ONLY") throw new AccessError(403);
  const propertyId = z.uuid().parse(id);
  const { bedId, status } = z
    .object({
      bedId: z.uuid(),
      status: z.enum(["VACANT", "UNAVAILABLE"]),
    })
    .strict()
    .parse(input);
  return getDb().$transaction(async (tx) => {
    const organizationId = await assertPartner(tx, actor.id, "OWNER");
    if (organizationId !== actor.organizationId) throw new AccessError(403);
    const updated = await tx.bed.updateMany({
      where: {
        id: bedId,
        status: status === "VACANT" ? "UNAVAILABLE" : "VACANT",
        room: {
          floor: {
            building: {
              property: {
                id: propertyId,
                ownershipType: "PARTNER",
                partnerOrganizationId: organizationId,
                partnerOrganization: { serviceMode: "LISTING_ONLY" },
              },
            },
          },
        },
      },
      data: { status },
    });
    if (!updated.count)
      throw new OperationError(
        "This bed's availability has changed. Refresh and try again.",
      );
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId,
      action: "BED_AVAILABILITY_CHANGED",
      subjectType: "Bed",
      subjectId: bedId,
    });
    return { id: bedId };
  });
}

export async function updatePartnerRoomPricing(id: string, input: unknown) {
  const actor = await partnerActor("OWNER");
  const propertyId = z.uuid().parse(id);
  const data = partnerRoomPricingSchema.parse(input);
  return getDb().$transaction(async (tx) => {
    const organizationId = await assertPartner(tx, actor.id, "OWNER");
    await assertPartnerProperty(tx, propertyId, organizationId);
    const room = await tx.room.findFirst({
      where: {
        id: data.roomId,
        floor: { building: { propertyId } },
      },
      select: { id: true, roomTypeId: true },
    });
    if (!room) throw new AccessError(404);
    const prices = {
      monthlyRentPaise: data.monthlyRent,
      dailyRentPaise: data.dailyRent,
      depositPaise: data.deposit,
      maintenancePaise: data.maintenance,
    };
    await tx.room.update({
      where: { id: room.id },
      data: { kind: data.kind, ...prices },
    });
    await tx.roomType.update({
      where: { id: room.roomTypeId },
      data: prices,
    });
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId,
      action: "PARTNER_PROPERTY_UPDATED",
      subjectType: "Room",
      subjectId: room.id,
      metadata: { change: "owner-controlled-pricing" },
    });
    return { id: room.id };
  });
}

export async function addPartnerLayoutUnit(id: string, input: unknown) {
  const actor = await partnerActor("OWNER");
  const propertyId = z.uuid().parse(id);
  const data = partnerLayoutUnitSchema.parse(input);
  return getDb().$transaction(async (tx) => {
    const organizationId = await assertPartner(tx, actor.id, "OWNER");
    await assertPartnerProperty(tx, propertyId, organizationId);
    if (actor.serviceMode === "LISTING_ONLY") {
      const property = await tx.property.findUniqueOrThrow({
        where: { id: propertyId },
        select: { subscriptionTenantLimit: true },
      });
      if (property.subscriptionTenantLimit + data.bedCodes.length > 10000)
        throw new OperationError("A PG can list up to 10,000 beds.");
    }
    const building = await tx.building.findFirst({
      where: { id: data.buildingId, propertyId },
      select: { id: true },
    });
    if (!building) throw new AccessError(404);
    const floor = await tx.floor.upsert({
      where: {
        buildingId_number: {
          buildingId: building.id,
          number: data.floorNumber,
        },
      },
      create: {
        buildingId: building.id,
        name: data.floorName,
        number: data.floorNumber,
        sortOrder: data.floorNumber,
      },
      update: { name: data.floorName },
      select: { id: true },
    });
    if (
      await tx.room.findFirst({
        where: { floorId: floor.id, name: data.unitName },
        select: { id: true },
      })
    )
      throw new OperationError(
        "A room or flat with this name already exists on the selected floor.",
      );
    const slugBase =
      data.unitName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 55) || "unit";
    const roomType = await tx.roomType.create({
      data: {
        propertyId,
        slug: `${slugBase}-${randomUUID().slice(0, 8)}`,
        name: `${data.unitName} ${data.kind === "FLAT" ? "flat" : "room"}`,
        sharingCapacity: data.bedCodes.length,
        monthlyRentPaise: data.monthlyRent,
        dailyRentPaise: data.dailyRent,
        depositPaise: data.deposit,
        maintenancePaise: data.maintenance,
      },
      select: { id: true },
    });
    const room = await tx.room.create({
      data: {
        floorId: floor.id,
        roomTypeId: roomType.id,
        name: data.unitName,
        kind: data.kind,
        capacity: data.bedCodes.length,
        status: "ACTIVE",
        isPublic: true,
        monthlyRentPaise: data.monthlyRent,
        dailyRentPaise: data.dailyRent,
        depositPaise: data.deposit,
        maintenancePaise: data.maintenance,
        beds: {
          create: data.bedCodes.map((bedCode, sortOrder) => ({
            bedCode,
            sortOrder,
            status: "VACANT" as const,
          })),
        },
      },
      select: { id: true },
    });
    await tx.property.update({
      where: { id: propertyId },
      data: {
        layoutConfiguredAt: new Date(),
        ...(actor.serviceMode === "LISTING_ONLY"
          ? { subscriptionTenantLimit: { increment: data.bedCodes.length } }
          : {}),
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId,
      action: "ROOM_CREATED",
      subjectType: "Room",
      subjectId: room.id,
      metadata: { source: "partner-owner-layout" },
    });
    return room;
  });
}

export async function updatePartnerProperty(id: string, input: unknown) {
  const actor = await partnerActor();
  const propertyId = z.uuid().parse(id),
    data = partnerPropertySchema.parse(input);
  return getDb().$transaction(async (tx) => {
    const org = await assertPartner(tx, actor.id);
    const current = await tx.property.findFirst({
      where: {
        id: propertyId,
        ownershipType: "PARTNER",
        partnerOrganizationId: org,
      },
      select: {
        subscriptionTenantLimit: true,
        _count: {
          select: {
            tenancies: {
              where: {
                lifecycle: { notIn: ["CHECKED_OUT", "SUSPENDED"] },
              },
            },
          },
        },
      },
    });
    if (!current) throw new AccessError(404);
    const subscriptionTenantLimit =
      actor.serviceMode === "LISTING_ONLY"
        ? current.subscriptionTenantLimit
        : data.subscriptionTenantLimit;
    if (
      actor.role !== "OWNER" &&
      subscriptionTenantLimit !== current.subscriptionTenantLimit
    )
      throw new AccessError(403);
    if (subscriptionTenantLimit < current._count.tenancies)
      throw new OperationError(
        `Licensed capacity cannot be lower than the ${current._count.tenancies} current resident records.`,
      );
    await tx.property.update({
      where: { id: propertyId },
      data: { ...data, subscriptionTenantLimit },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId,
      action: "PARTNER_PROPERTY_UPDATED",
      subjectType: "Property",
      subjectId: propertyId,
    });
    return { id: propertyId };
  });
}

export async function savePartnerListing(id: string, input: unknown) {
  const actor = await partnerActor();
  const propertyId = z.uuid().parse(id),
    data = listingSchema.parse(input);
  return getDb().$transaction(async (tx) => {
    const org = await assertPartner(tx, actor.id);
    await assertPartnerProperty(tx, propertyId, org);
    const existing = await tx.publicPropertyListing.findUnique({
      where: { slug: data.slug },
      select: { propertyId: true },
    });
    if (existing && existing.propertyId !== propertyId)
      throw new OperationError("That public URL is already in use.");
    const listing = await tx.publicPropertyListing.upsert({
      where: { propertyId },
      create: { propertyId, ...data, listingStatus: "DRAFT" },
      update: data,
      select: { id: true },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId,
      action: "PARTNER_LISTING_UPDATED",
      subjectType: "PublicPropertyListing",
      subjectId: listing.id,
    });
    return listing;
  });
}

export async function setPartnerListingStatus(
  id: string,
  action: "publish" | "pause" | "archive" | "draft",
) {
  const actor = await partnerActor();
  const propertyId = z.uuid().parse(id);
  return getDb().$transaction(async (tx) => {
    const orgId = await assertPartner(tx, actor.id);
    await lockPartner(tx, orgId);
    const property = await assertPartnerProperty(tx, propertyId, orgId);
    const listing = await tx.publicPropertyListing.findUnique({
      where: { propertyId },
    });
    if (!listing)
      throw new OperationError(
        "Save listing information before changing publication status.",
      );
    if (action === "publish") {
      const sub = await tx.partnerSubscription.findUnique({
        where: { organizationId: orgId },
        include: { plan: true },
      });
      if (!subscriptionEligible(sub))
        throw new OperationError(
          "An active subscription is required to publish.",
        );
      if (property.status !== "ACTIVE")
        throw new OperationError("Activate the property before publishing.");
      const offerings = await tx.publicRoomOffering.count({
        where: { propertyId, monthlyRentPaise: { gt: 0 } },
      });
      if (!offerings)
        throw new OperationError(
          "Add a priced room offering before publishing.",
        );
      if (listing.listingStatus !== "PUBLISHED") {
        const published = await publishedPartnerListingCount(tx, orgId);
        if (published >= sub!.plan.publishedListingLimit)
          throw new OperationError(
            "Your plan has reached its published listing limit.",
          );
      }
    }
    const status =
      action === "publish"
        ? "PUBLISHED"
        : action === "pause"
          ? "PAUSED"
          : action === "archive"
            ? "ARCHIVED"
            : "DRAFT";
    if (listing.listingStatus === status) return { id: listing.id };
    await tx.publicPropertyListing.update({
      where: { id: listing.id },
      data: { listingStatus: status },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId,
      action:
        action === "publish"
          ? "PARTNER_LISTING_PUBLISHED"
          : action === "pause"
            ? "PARTNER_LISTING_PAUSED"
            : action === "archive"
              ? "PARTNER_LISTING_ARCHIVED"
              : "PARTNER_LISTING_DRAFTED",
      subjectType: "PublicPropertyListing",
      subjectId: listing.id,
    });
    return { id: listing.id };
  });
}

export async function upsertPartnerOffering(id: string, input: unknown) {
  const actor = await partnerActor();
  const propertyId = z.uuid().parse(id),
    data = offeringSchema.parse(input);
  return getDb().$transaction(async (tx) => {
    const org = await assertPartner(tx, actor.id);
    await assertPartnerProperty(tx, propertyId, org);
    const existing = await tx.roomType.findUnique({
      where: { propertyId_slug: { propertyId, slug: data.slug } },
      select: {
        id: true,
        sharingCapacity: true,
        partnerAvailableBeds: true,
        rooms: { select: { id: true }, take: 1 },
      },
    });
    if (existing?.rooms.length)
      throw new OperationError(
        "This room type is linked to operational inventory and cannot be edited here.",
      );
    if (existing && existing.sharingCapacity !== data.sharingCapacity)
      throw new OperationError(
        "Sharing capacity cannot change after creating an offering.",
      );
    const room = await tx.roomType.upsert({
      where: { propertyId_slug: { propertyId, slug: data.slug } },
      create: {
        propertyId,
        slug: data.slug,
        name: data.name,
        sharingCapacity: data.sharingCapacity,
        monthlyRentPaise: data.monthlyRent,
        dailyRentPaise: data.dailyRent,
        depositPaise: data.deposit,
        maintenancePaise: data.maintenance,
        partnerAvailableBeds: data.availableBeds,
        partnerTotalBeds: data.totalBeds,
      },
      update: {
        name: data.name,
        monthlyRentPaise: data.monthlyRent,
        dailyRentPaise: data.dailyRent,
        depositPaise: data.deposit,
        maintenancePaise: data.maintenance,
        partnerAvailableBeds: data.availableBeds,
        partnerTotalBeds: data.totalBeds,
      },
      select: { id: true },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId,
      action: "PARTNER_PROPERTY_UPDATED",
      subjectType: "Property",
      subjectId: propertyId,
    });
    return room;
  });
}

export async function invitePartnerPropertyAdmin(input: unknown) {
  const actor = await partnerActor("OWNER");
  const data = partnerAdminInviteSchema.parse(input);
  await consumeLimit("partner-property-admin-invite", actor.id, 20, 3600);
  const token = createToken();
  const invitation = await getDb().$transaction(async (tx) => {
    const organizationId = await assertPartner(tx, actor.id, "OWNER", true);
    await assertPartnerProperty(tx, data.propertyId, organizationId);
    if (
      await tx.user.findUnique({
        where: { email: data.email },
        select: { id: true },
      })
    )
      throw new OperationError(
        "This email already has an account. Use a different email or contact APNASTAY to link the identity safely.",
      );
    const user = await tx.user.create({
      data: {
        name: data.name,
        email: data.email,
        internalRole: "PROPERTY_ADMIN",
        assignment: {
          create: {
            propertyId: data.propertyId,
            ownershipType: "PARTNER",
          },
        },
      },
      select: { id: true },
    });
    const invite = await tx.invitation.create({
      data: {
        kind: "PROPERTY_ADMIN",
        userId: user.id,
        issuerId: actor.id,
        propertyId: data.propertyId,
        partnerOrganizationId: organizationId,
        email: data.email,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId: data.propertyId,
      action: "PROPERTY_ADMIN_INVITED",
      subjectType: "Invitation",
      subjectId: invite.id,
      metadata: { owner: "PARTNER" },
    });
    return invite;
  });
  try {
    await emailDelivery().sendActivation(data.email, token);
  } catch {
    await getDb().invitation.update({
      where: { id: invitation.id },
      data: { revokedAt: new Date() },
    });
    throw new OperationError(
      "Invitation email could not be delivered. Please try again later.",
    );
  }
  return { id: invitation.id };
}

export async function savePartnerAmenities(id: string, input: unknown) {
  const actor = await partnerActor();
  const propertyId = z.uuid().parse(id),
    data = amenitySchema.parse(input);
  return getDb().$transaction(async (tx) => {
    const org = await assertPartner(tx, actor.id);
    await assertPartnerProperty(tx, propertyId, org);
    const ids = [...new Set(data.amenityIds)];
    if ((await tx.amenity.count({ where: { id: { in: ids } } })) !== ids.length)
      throw new AccessError(404);
    await tx.propertyAmenity.deleteMany({ where: { propertyId } });
    if (ids.length)
      await tx.propertyAmenity.createMany({
        data: ids.map((amenityId) => ({ propertyId, amenityId })),
      });
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId,
      action: "PARTNER_PROPERTY_UPDATED",
      subjectType: "Property",
      subjectId: propertyId,
    });
    return { id: propertyId };
  });
}

export async function addPartnerRule(id: string, input: unknown) {
  const actor = await partnerActor();
  const propertyId = z.uuid().parse(id),
    data = ruleSchema.parse(input);
  return getDb().$transaction(async (tx) => {
    const org = await assertPartner(tx, actor.id);
    await assertPartnerProperty(tx, propertyId, org);
    const rule = await tx.propertyRule.create({
      data: { propertyId, ...data, isPublic: true },
      select: { id: true },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId,
      action: "PARTNER_PROPERTY_UPDATED",
      subjectType: "Property",
      subjectId: propertyId,
    });
    return rule;
  });
}

export async function removePartnerRule(
  propertyIdInput: string,
  ruleIdInput: string,
) {
  const actor = await partnerActor();
  const propertyId = z.uuid().parse(propertyIdInput),
    ruleId = z.uuid().parse(ruleIdInput);
  return getDb().$transaction(async (tx) => {
    const org = await assertPartner(tx, actor.id);
    await assertPartnerProperty(tx, propertyId, org);
    const result = await tx.propertyRule.deleteMany({
      where: { id: ruleId, propertyId },
    });
    if (!result.count) throw new AccessError(404);
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId,
      action: "PARTNER_PROPERTY_UPDATED",
      subjectType: "Property",
      subjectId: propertyId,
    });
    return { id: ruleId };
  });
}

export async function addPartnerMedia(
  id: string,
  input: unknown,
  verifiedUpload = false,
) {
  const actor = await partnerActor();
  const propertyId = z.uuid().parse(id),
    data = mediaSchema.parse(input);
  if (
    !verifiedUpload &&
    !(await propertyPhotoStored(data.storageKey, propertyId))
  )
    throw new OperationError(
      "Upload the image before adding it to the listing.",
    );
  return getDb().$transaction(async (tx) => {
    const org = await assertPartner(tx, actor.id);
    await assertPartnerProperty(tx, propertyId, org);
    if (
      await tx.propertyMedia.findFirst({
        where: { propertyId, storageKey: data.storageKey },
        select: { id: true },
      })
    )
      throw new OperationError("This image is already part of the listing.");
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
      action: "PARTNER_PROPERTY_UPDATED",
      subjectType: "Property",
      subjectId: propertyId,
    });
    return media;
  });
}

export async function removePartnerMedia(
  propertyIdInput: string,
  mediaIdInput: string,
) {
  const actor = await partnerActor();
  const propertyId = z.uuid().parse(propertyIdInput),
    mediaId = z.uuid().parse(mediaIdInput);
  const removed = await getDb().$transaction(async (tx) => {
    const org = await assertPartner(tx, actor.id);
    await assertPartnerProperty(tx, propertyId, org);
    const media = await tx.propertyMedia.findFirst({
      where: { id: mediaId, propertyId },
      select: { storageKey: true },
    });
    if (!media) throw new AccessError(404);
    const result = await tx.propertyMedia.deleteMany({
      where: { id: mediaId, propertyId },
    });
    if (!result.count) throw new AccessError(404);
    const stillUsed = await tx.propertyMedia.count({
      where: { storageKey: media.storageKey },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      propertyId,
      action: "PARTNER_PROPERTY_UPDATED",
      subjectType: "Property",
      subjectId: propertyId,
    });
    return { id: mediaId, storageKey: stillUsed ? null : media.storageKey };
  });
  if (removed.storageKey)
    await removePropertyPhoto(removed.storageKey, propertyId).catch(() => {});
  return { id: removed.id };
}

export async function invitePartnerMember(input: unknown) {
  const actor = await partnerActor("OWNER");
  const data = memberInviteSchema.parse(input);
  await consumeLimit("partner-invite", actor.id, 20, 3600);
  const token = createToken();
  const invitation = await getDb().$transaction(async (tx) => {
    const org = await assertPartner(tx, actor.id, "OWNER");
    if (
      await tx.user.findUnique({
        where: { email: data.email },
        select: { id: true },
      })
    )
      throw new OperationError(
        "This email already has an account. Contact APNASTAY to link an existing identity.",
      );
    const user = await tx.user.create({
      data: {
        name: data.name,
        email: data.email,
        internalRole: "NONE",
      },
    });
    const membership = await tx.partnerMembership.create({
      data: {
        userId: user.id,
        organizationId: org,
        role: "ORGANIZATION_ADMIN",
      },
      select: { id: true },
    });
    const invite = await tx.invitation.create({
      data: {
        kind: "PARTNER_MEMBER",
        userId: user.id,
        issuerId: actor.id,
        partnerOrganizationId: org,
        email: data.email,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "PARTNER_MEMBER_INVITED",
      subjectType: "PartnerMembership",
      subjectId: membership.id,
    });
    return invite;
  });
  try {
    await emailDelivery().sendActivation(data.email, token);
  } catch {
    await getDb().invitation.update({
      where: { id: invitation.id },
      data: { revokedAt: new Date() },
    });
    throw new OperationError(
      "Invitation email could not be delivered. Contact support to retry.",
    );
  }
  return { id: invitation.id };
}

export async function removePartnerMember(id: string) {
  const actor = await partnerActor("OWNER");
  const memberId = z.uuid().parse(id);
  return getDb().$transaction(async (tx) => {
    const org = await assertPartner(tx, actor.id, "OWNER");
    const member = await tx.partnerMembership.findFirst({
      where: { id: memberId, organizationId: org, role: "ORGANIZATION_ADMIN" },
      select: { userId: true },
    });
    if (!member) throw new AccessError(404);
    await tx.partnerMembership.delete({ where: { id: memberId } });
    await tx.session.deleteMany({ where: { userId: member.userId } });
    await tx.invitation.updateMany({
      where: {
        userId: member.userId,
        kind: "PARTNER_MEMBER",
        consumedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "PARTNER_MEMBER_REMOVED",
      subjectType: "PartnerMembership",
      subjectId: memberId,
    });
    return { id: memberId };
  });
}

export async function reissuePartnerMember(id: string) {
  const actor = await partnerActor("OWNER");
  const memberId = z.uuid().parse(id);
  await consumeLimit("partner-reissue", actor.id, 10, 3600);
  const token = createToken();
  const invitation = await getDb().$transaction(async (tx) => {
    const org = await assertPartner(tx, actor.id, "OWNER");
    const member = await tx.partnerMembership.findFirst({
      where: {
        id: memberId,
        organizationId: org,
        role: "ORGANIZATION_ADMIN",
        user: { status: "INVITED" },
      },
      select: { userId: true, user: { select: { email: true } } },
    });
    if (!member) throw new AccessError(404);
    const current = await tx.invitation.findFirst({
      where: {
        userId: member.userId,
        partnerOrganizationId: org,
        kind: "PARTNER_MEMBER",
        consumedAt: null,
      },
      orderBy: { createdAt: "desc" },
    });
    if (!current) throw new AccessError(404);
    const updated = await tx.invitation.update({
      where: { id: current.id },
      data: {
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + 86400000),
        revokedAt: null,
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "INVITATION_REISSUED",
      subjectType: "Invitation",
      subjectId: updated.id,
    });
    return updated;
  });
  try {
    await emailDelivery().sendActivation(invitation.email, token);
  } catch {
    await getDb().invitation.update({
      where: { id: invitation.id },
      data: { revokedAt: new Date() },
    });
    throw new OperationError(
      "Invitation email could not be delivered. Please try again later.",
    );
  }
  return { id: invitation.id };
}

export async function updatePartnerSettings(input: unknown) {
  const actor = await partnerActor();
  const data = partnerSettingsSchema.parse(input);
  return getDb().$transaction(async (tx) => {
    await assertPartner(tx, actor.id);
    await tx.user.update({
      where: { id: actor.id },
      data: { name: data.name },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "PARTNER_ACCOUNT_UPDATED",
      subjectType: "User",
      subjectId: actor.id,
    });
    return { id: actor.id };
  });
}
