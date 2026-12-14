import "server-only";
import { getDb } from "@/database/client";
import { AccessError, OperationError } from "@/server/security/errors";
import { propertyEnquirySchema } from "@/domain/leads/enquiries";
import { dateValue } from "@/domain/admin/domain";
import { visitDates } from "@/domain/discovery/visits";
import { getEnv } from "@/server/config/env";
import {
  enquiryPropertyWhere,
  publishedWhere,
} from "@/server/repositories/property-discovery";

export async function submitPropertyEnquiry(input: unknown) {
  const { slug, key, campaign, availabilityEmailOptIn, visit, ...contact } =
    propertyEnquirySchema.parse(input);
  await getDb().$transaction(async (tx) => {
    const listing = await tx.publicPropertyListing.findFirst({
      where: {
        ...publishedWhere(),
        slug,
        AND: { property: enquiryPropertyWhere },
      },
      select: { propertyId: true },
    });
    if (!listing) throw new AccessError(404);
    if (visit) {
      const { today, firstVisit, lastVisit } = visitDates(
        getEnv().APP_TIMEZONE,
      );
      if (
        visit.date < firstVisit ||
        visit.date > lastVisit ||
        (visit.moveIn && visit.moveIn < today)
      ) {
        const existing = await tx.propertyEnquiry.findUnique({
          where: {
            propertyId_submissionKey: {
              propertyId: listing.propertyId,
              submissionKey: key,
            },
          },
          select: { visitStatus: true },
        });
        if (existing?.visitStatus) return;
        throw new OperationError(
          "Choose a visit date between tomorrow and 90 days from today, and a move-in date of today or later.",
        );
      }
    }
    await tx.propertyEnquiry.createMany({
      data: {
        ...contact,
        propertyId: listing.propertyId,
        submissionKey: key,
        source: "WEBSITE",
        campaignSource: campaign?.source,
        campaignMedium: campaign?.medium,
        campaignName: campaign?.name,
        availabilityEmailOptInAt: availabilityEmailOptIn ? new Date() : null,
        ...(visit && {
          intendedMoveInDate: visit.moveIn ? dateValue(visit.moveIn) : null,
          visitPreferredDate: dateValue(visit.date),
          visitPreferredWindow: visit.window,
          visitStatus: "REQUESTED" as const,
        }),
      },
      skipDuplicates: true,
    });
  });
  return { ok: true };
}
