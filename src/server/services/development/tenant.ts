import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { developmentLoginEnabled } from "@/server/auth/development";
import { fictionalPdf, validateFile } from "@/domain/documents/validation";
import { localDocumentStorage } from "@/server/documents/storage";
import { businessToday, dateValue } from "@/domain/admin/domain";

// Additive, fictional records used only by the guarded local 3 / 3 experience.
export async function seedTenantPortal(
  tx: Prisma.TransactionClient,
  id: (key: string) => string,
) {
  if (!developmentLoginEnabled())
    throw new Error("Development fixtures unavailable.");
  const propertyId = id("property-0"),
    tenancyId = id("tenancy"),
    tenantId = id("tenant"),
    actorId = id("user-2"),
    tenantUserId = id("user-3");
  const profile = await tx.tenantProfile.findUniqueOrThrow({
    where: { id: tenantId },
  });
  if (!profile.phone && !profile.permanentAddress && !profile.emergencyName)
    await tx.tenantProfile.update({
      where: { id: tenantId },
      data: {
        phone: "+91 90000 00003",
        dateOfBirth: new Date("1998-04-12T00:00:00Z"),
        gender: "Prefer not to say",
        permanentAddress: "Fictional permanent address, Pune, Maharashtra",
        previousAddress: "Fictional previous address, Nagpur, Maharashtra",
        companyName: "DEV Example Technologies",
        employeeId: "DEV-EMP-003",
        designation: "Product Associate",
        officeAddress: "Fictional business park, Pune",
        officeContact: "office@example.invalid",
        joiningDate: new Date("2025-07-01T00:00:00Z"),
        emergencyName: "DEV Emergency Contact",
        emergencyRelationship: "Sibling",
        emergencyPhone: "+91 90000 00999",
        emergencyAddress: "Fictional emergency address, Pune",
      },
    });
  if (!(await tx.identityVerification.count({ where: { tenantId } })))
    await tx.identityVerification.create({
      data: {
        id: id("tenant-manual-verification"),
        tenantId,
        method: "MANUAL_DOCUMENT",
        status: "PENDING",
        assurance: "NONE",
      },
    });
  const stay = await tx.tenancy.findUniqueOrThrow({ where: { id: tenancyId } });
  const assignment = await tx.bedAssignment.findFirst({
    where: { tenancyId, endsOn: null },
    include: { bed: { include: { room: true } } },
  });
  if (assignment && !(await tx.booking.findUnique({ where: { tenancyId } })))
    await tx.booking.create({
      data: {
        id: id("tenant-active-booking"),
        propertyId,
        tenancyId,
        roomTypeId: assignment.bed.room.roomTypeId,
        bedId: assignment.bedId,
        plannedCheckIn: stay.actualCheckInDate ?? dateValue(businessToday()),
        expectedCheckoutDate: stay.expectedCheckoutDate,
        status: "CHECKED_IN",
        source: "ADMIN",
        createdBy: actorId,
      },
    });
  const maintenanceId = id("tenant-portal-maintenance");
  if (
    assignment &&
    !(await tx.operationalRequest.findUnique({ where: { id: maintenanceId } }))
  )
    await tx.operationalRequest.create({
      data: {
        id: maintenanceId,
        propertyId,
        kind: "MAINTENANCE",
        title: "DEV Wi-Fi signal issue",
        description:
          "Fictional tenant maintenance request for the connected stay experience.",
        category: "INTERNET_WIFI",
        priority: "NORMAL",
        status: "SCHEDULED",
        origin: "TENANT",
        createdBy: tenantUserId,
        tenancyId,
        maintenance: {
          create: {
            buildingId: assignment.bed.room.floorId ? id("building-0") : null,
            floorId: assignment.bed.room.floorId,
            roomId: assignment.bed.roomId,
            bedId: assignment.bedId,
            scheduledAt: new Date(Date.now() + 86400000),
          },
        },
        events: {
          create: [
            {
              actorId: tenantUserId,
              type: "CREATED",
              body: "Submitted by you.",
              visibility: "TENANT_VISIBLE",
            },
            {
              actorId,
              type: "SCHEDULE",
              body: "A visit has been scheduled for tomorrow.",
              visibility: "TENANT_VISIBLE",
            },
          ],
        },
      },
    });
  const documentId = id("tenant-tenancy-agreement"),
    storageKey = id("tenant-tenancy-agreement-file");
  if (!(await tx.document.findUnique({ where: { id: documentId } }))) {
    const validation = validateFile(
        "fictional-tenancy-agreement.pdf",
        "application/pdf",
        fictionalPdf,
      ),
      storage = localDocumentStorage();
    try {
      await storage.put(storageKey, fictionalPdf);
    } catch (error) {
      if (!(
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "EEXIST"
      ))
        throw error;
    }
    await tx.document.create({
      data: {
        id: documentId,
        propertyId,
        provider: storage.provider,
        storageKey,
        filename: validation.filename,
        mediaType: validation.mediaType,
        size: validation.size,
        sha256: validation.sha256,
        category: "TENANCY_AGREEMENT",
        classification: "SENSITIVE",
        status: "AVAILABLE",
        scanProvider: "DEVELOPMENT_FIXTURE_MOCK",
        scannedAt: new Date(),
        uploadedBy: actorId,
        tenancyId,
      },
    });
  }
}
