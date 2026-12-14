import { z } from "zod";
import { tenantInvitation } from "@/server/services/admissions/tenant-admission";
import { invitationToken } from "@/domain/admission/schema";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";
import { limitRequest } from "@/server/security/rate-limit";
import { getDb } from "@/database/client";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    await limitRequest(request, "admission-context", 30);
    const { token } = await readJson(
      request,
      z.object({ token: invitationToken }).strict(),
    );
    const invitation = await tenantInvitation(token);
    const settings = invitation.property?.admissionSettings;
    const property = invitation.property;
    const stay =
      invitation.kind === "TENANT" && invitation.propertyId
        ? await getDb().tenancy.findFirst({
            where: {
              propertyId: invitation.propertyId,
              tenant: { userId: invitation.userId },
              lifecycle: "INVITED",
            },
            select: {
              id: true,
              expectedCheckIn: true,
              bedAssignments: {
                where: { endsOn: null },
                take: 1,
                orderBy: { startsOn: "desc" },
                select: {
                  bed: {
                    select: { bedCode: true, room: { select: { name: true } } },
                  },
                },
              },
            },
          })
        : null;
    const bed = stay?.bedAssignments[0]?.bed;
    return privateJson({
      kind: invitation.kind,
      name: invitation.user.name,
      propertyName: invitation.property?.name,
      ownershipType: property?.ownershipType,
      businessName:
        property?.ownershipType === "APNASTAY"
          ? "ApnaStay"
          : property?.partnerOrganization?.brandName ||
            property?.partnerOrganization?.legalName ||
            settings?.ownerName,
      propertyAddress: property
        ? [
            property.addressLine1,
            property.addressLine2,
            property.locality,
            property.city,
            property.state,
            property.postalCode,
          ]
            .filter(Boolean)
            .join(", ")
        : "",
      propertyPhone: settings?.phone ?? null,
      propertyEmail: settings?.email ?? null,
      ownerName: settings?.ownerName ?? null,
      reference: (stay?.id ?? invitation.id).slice(0, 8).toUpperCase(),
      bedLabel: bed ? `${bed.room.name} / ${bed.bedCode}` : "Not assigned",
      joiningDate: stay?.expectedCheckIn?.toISOString().slice(0, 10) ?? null,
      terms: settings?.terms ?? null,
      revision: settings?.revision ?? null,
      identityProvider: "MANUAL_DOCUMENT",
      digiLocker: "PENDING_APPROVAL",
    });
  } catch (error) {
    return errorResponse(error);
  }
}
