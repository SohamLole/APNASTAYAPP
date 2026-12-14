import "server-only";
import { existsSync } from "node:fs";
import path from "node:path";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/database/client";
import {
  PUBLIC_COVER_PATTERN,
  CLOUDINARY_COVER_PATTERN,
  parsePublicSlug,
  type PublicProperty,
  type PublicPropertyDetails,
} from "@/domain/discovery/public-property";
import {
  PAGE_SIZE,
  rentPaise,
  type SearchFilters,
} from "@/domain/discovery/search";

export const HOMEPAGE_PROPERTY_LIMIT = 6;
export const publishedWhere = (): Prisma.PublicPropertyListingWhereInput => ({
  listingStatus: "PUBLISHED",
  property: {
    status: "ACTIVE",
    OR: [
      { ownershipType: "APNASTAY" },
      {
        ownershipType: "PARTNER",
        partnerOrganization: {
          status: "ACTIVE",
          subscription: {
            status: "ACTIVE",
            startedAt: { lte: new Date() },
            currentPeriodEnd: { gt: new Date() },
          },
        },
      },
    ],
    ...(process.env.NODE_ENV === "production"
      ? { isDevelopmentFixture: false }
      : {}),
  },
});

export const enquiryPropertyWhere = {
  OR: [
    { ownershipType: "APNASTAY" },
    {
      ownershipType: "PARTNER",
      partnerOrganization: { serviceMode: "LISTING_ONLY" },
    },
  ],
} satisfies Prisma.PropertyWhereInput;
const amenitySelect = { slug: true, name: true, category: true } as const;
const publicSelect = {
  slug: true,
  publicLocationLabel: true,
  shortDescription: true,
  currency: true,
  property: {
    select: {
      name: true,
      ownershipType: true,
      discovery: { select: { startingRentPaise: true, availableBeds: true } },
      offerings: { select: { name: true }, distinct: ["name"] },
      amenities: {
        select: { amenity: { select: amenitySelect } },
        orderBy: { amenity: { slug: "asc" } },
      },
      media: {
        where: { listingStatus: "PUBLISHED" },
        select: { storageKey: true, altText: true },
        orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }, { id: "asc" }],
        take: 12,
      },
    },
  },
} satisfies Prisma.PublicPropertyListingSelect;
type PublicRow = Prisma.PublicPropertyListingGetPayload<{
  select: typeof publicSelect;
}>;
function safeMedia(src: string) {
  const remote = CLOUDINARY_COVER_PATTERN.exec(src);
  if (remote && remote[1] === process.env.CLOUDINARY_CLOUD_NAME) return src;
  if (
    PUBLIC_COVER_PATTERN.test(src) &&
    existsSync(path.join(process.cwd(), "public", src))
  )
    return src;
  return null;
}
function project(row: PublicRow): PublicProperty {
  return {
    slug: row.slug,
    name: row.property.name,
    ownership: row.property.ownershipType,
    publicLocationLabel: row.publicLocationLabel,
    shortDescription: row.shortDescription,
    coverImagePath:
      row.property.media.map((m) => safeMedia(m.storageKey)).find(Boolean) ??
      null,
    startingRentPaise:
      row.property.discovery?.startingRentPaise?.toString() ?? null,
    currency: row.currency,
    availableBeds: row.property.discovery?.availableBeds ?? 0,
    sharingTypes: [...new Set(row.property.offerings.map((o) => o.name))],
    amenities: row.property.amenities.map((a) => a.amenity),
  };
}
export async function getHomepagePublicProperties(): Promise<PublicProperty[]> {
  return (
    await getDb().publicPropertyListing.findMany({
      where: publishedWhere(),
      select: publicSelect,
      orderBy: [{ createdAt: "desc" }, { slug: "asc" }],
      take: HOMEPAGE_PROPERTY_LIMIT,
    })
  ).map(project);
}
export async function getPublishedProperty(
  slug: unknown,
): Promise<PublicProperty | null> {
  const safeSlug = parsePublicSlug(slug);
  if (!safeSlug) return null;
  const row = await getDb().publicPropertyListing.findFirst({
    where: { ...publishedWhere(), slug: safeSlug },
    select: publicSelect,
  });
  return row ? project(row) : null;
}
export async function getPropertyDetails(
  slug: unknown,
): Promise<PublicPropertyDetails | null> {
  const safeSlug = parsePublicSlug(slug);
  if (!safeSlug) return null;
  const row = await getDb().publicPropertyListing.findFirst({
    where: { ...publishedWhere(), slug: safeSlug },
    select: {
      ...publicSelect,
      description: true,
      property: {
        select: {
          ...publicSelect.property.select,
          showFullAddressPublicly: true,
          partnerOrganization: { select: { serviceMode: true } },
          rules: {
            where: { isPublic: true },
            select: { title: true, description: true },
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
          },
          offerings: {
            select: {
              slug: true,
              name: true,
              sharingCapacity: true,
              monthlyRentPaise: true,
              dailyRentPaise: true,
              depositPaise: true,
              maintenancePaise: true,
              availableBeds: true,
              configuredBeds: true,
            },
            orderBy: [
              { sharingCapacity: "asc" },
              { monthlyRentPaise: { sort: "asc", nulls: "last" } },
              { depositPaise: { sort: "asc", nulls: "last" } },
            ],
          },
        },
      },
    },
  });
  if (!row) return null;
  // Operational address is selected only after explicit consent, rechecked in the query.
  const address = row.property.showFullAddressPublicly
    ? await getDb().property.findFirst({
        where: {
          showFullAddressPublicly: true,
          publicListing: { ...publishedWhere(), slug: safeSlug },
        },
        select: {
          addressLine1: true,
          addressLine2: true,
          locality: true,
          city: true,
          state: true,
          postalCode: true,
          country: true,
        },
      })
    : null;
  return {
    ...project(row),
    description: row.description,
    acceptsEnquiries:
      row.property.ownershipType === "APNASTAY" ||
      row.property.partnerOrganization?.serviceMode === "LISTING_ONLY",
    fullAddress: address
      ? Object.values(address).filter(Boolean).join(", ")
      : null,
    media: row.property.media.flatMap((m) => {
      const src = safeMedia(m.storageKey);
      return src ? [{ src, alt: m.altText }] : [];
    }),
    rules: row.property.rules,
    offerings: row.property.offerings.map((o) => ({
      ...o,
      monthlyRentPaise: o.monthlyRentPaise?.toString() ?? null,
      dailyRentPaise: o.dailyRentPaise?.toString() ?? null,
      depositPaise: o.depositPaise?.toString() ?? null,
      maintenancePaise: o.maintenancePaise?.toString() ?? null,
    })),
  };
}
function searchOffering(
  filters: SearchFilters,
  requirePriced = false,
): Prisma.PublicRoomOfferingWhereInput {
  return {
    ...(filters.sharing ? { slug: filters.sharing } : {}),
    ...(requirePriced || filters.available || filters.minRent || filters.maxRent
      ? { availableBeds: { gt: 0 } }
      : {}),
    ...(requirePriced || filters.minRent || filters.maxRent
      ? {
          monthlyRentPaise: {
            ...(requirePriced ? { not: null } : {}),
            ...(filters.minRent ? { gte: rentPaise(filters.minRent) } : {}),
            ...(filters.maxRent ? { lte: rentPaise(filters.maxRent) } : {}),
          },
        }
      : {}),
  };
}

function searchListings(
  filters: SearchFilters,
  offering: Prisma.PublicRoomOfferingWhereInput,
): Prisma.PublicPropertyListingWhereInput {
  return {
    AND: [
      publishedWhere(),
      {
        ...(filters.location
          ? {
              OR: [
                {
                  publicLocationLabel: {
                    contains: filters.location,
                    mode: "insensitive",
                  },
                },
                ...["name", "locality", "city", "state"].map((field) => ({
                  property: {
                    [field]: {
                      contains: filters.location,
                      mode: "insensitive",
                    },
                  },
                })),
              ],
            }
          : {}),
        property: {
          ...(Object.keys(offering).length
            ? { offerings: { some: offering } }
            : {}),
          AND: filters.amenities.map((slug) => ({
            amenities: { some: { amenity: { slug } } },
          })),
        },
      },
    ],
  };
}

export async function searchPublicProperties(filters: SearchFilters) {
  const where = searchListings(filters, searchOffering(filters));
  const orderBy: Prisma.PublicPropertyListingOrderByWithRelationInput[] =
    filters.sort.startsWith("price-")
      ? [
          {
            property: {
              discovery: {
                startingRentPaise: {
                  sort: filters.sort === "price-asc" ? "asc" : "desc",
                  nulls: "last",
                },
              },
            },
          },
          { slug: "asc" },
        ]
      : [
          { property: { discovery: { availableBeds: "desc" } } },
          { slug: "asc" },
        ];
  const [total, rows] = await getDb().$transaction(
    [
      getDb().publicPropertyListing.count({ where }),
      getDb().publicPropertyListing.findMany({
        where,
        select: publicSelect,
        orderBy,
        skip: (filters.page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  return {
    total,
    pages: Math.ceil(total / PAGE_SIZE),
    properties: rows.map(project),
  };
}

export async function searchVisitableProperties(filters: SearchFilters) {
  const offering = searchOffering(filters, true);
  const where = {
    AND: [
      searchListings(filters, offering),
      { property: enquiryPropertyWhere },
    ],
  } satisfies Prisma.PublicPropertyListingWhereInput;
  const [total, rows] = await getDb().$transaction(
    [
      getDb().publicPropertyListing.count({ where }),
      getDb().publicPropertyListing.findMany({
        where,
        select: {
          ...publicSelect,
          property: {
            select: {
              ...publicSelect.property.select,
              offerings: {
                where: offering,
                select: { name: true, monthlyRentPaise: true },
                orderBy: [{ monthlyRentPaise: "asc" }, { slug: "asc" }],
                take: 1,
              },
            },
          },
        },
        orderBy: [
          { property: { discovery: { availableBeds: "desc" } } },
          { slug: "asc" },
        ],
        skip: (filters.page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  return {
    total,
    pages: Math.ceil(total / PAGE_SIZE),
    properties: rows.flatMap((row) => {
      const room = row.property.offerings[0];
      if (!room || room.monthlyRentPaise === null) return [];
      const { slug, name, ownership, publicLocationLabel, coverImagePath } =
        project(row);
      return [
        {
          slug,
          name,
          ownership,
          publicLocationLabel,
          coverImagePath,
          currency: row.currency,
          room: {
            name: room.name,
            rentPaise: room.monthlyRentPaise.toString(),
          },
        },
      ];
    }),
  };
}
export async function getSearchOptions() {
  const [sharing, amenities] = await Promise.all([
    getDb().publicRoomOffering.findMany({
      where: { property: { publicListing: publishedWhere() } },
      distinct: ["slug"],
      select: { slug: true, name: true },
      orderBy: [{ sharingCapacity: "asc" }, { slug: "asc" }],
      take: 100,
    }),
    getDb().amenity.findMany({
      where: {
        properties: { some: { property: { publicListing: publishedWhere() } } },
      },
      select: amenitySelect,
      orderBy: { name: "asc" },
      take: 100,
    }),
  ]);
  return { sharing, amenities };
}
