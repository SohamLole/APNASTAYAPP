export type PublicProperty = Readonly<{
  slug: string;
  name: string;
  ownership: "APNASTAY" | "PARTNER";
  publicLocationLabel: string | null;
  shortDescription: string | null;
  coverImagePath: string | null;
  startingRentPaise: string | null;
  currency: "INR";
  availableBeds?: number;
  sharingTypes?: string[];
  amenities?: { slug: string; name: string; category: string }[];
}>;

export type PublicPropertyDetails = PublicProperty & {
  description: string | null;
  acceptsEnquiries: boolean;
  fullAddress: string | null;
  media: { src: string; alt: string }[];
  rules: { title: string; description: string }[];
  offerings: {
    slug: string;
    name: string;
    sharingCapacity: number;
    monthlyRentPaise: string | null;
    dailyRentPaise: string | null;
    depositPaise: string | null;
    maintenancePaise: string | null;
    availableBeds: number;
    configuredBeds: number;
  }[];
};

export const PUBLIC_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function bedAvailabilityLabel(availableBeds = 0) {
  if (availableBeds === 0) return "Sold out";
  if (availableBeds < 5) return `Only ${availableBeds} left`;
  return "Available";
}
export const PUBLIC_COVER_PATTERN =
  /^\/properties\/[a-z0-9][a-z0-9-]*\.(?:jpg|jpeg|png|webp|avif)$/;
export const CLOUDINARY_COVER_PATTERN =
  /^https:\/\/res\.cloudinary\.com\/([a-z0-9_-]{1,50})\/image\/upload\/v[0-9]{1,20}\/apnastay\/properties\/([0-9a-f-]{36})-([0-9a-f-]{36})\.(?:jpg|jpeg|png|webp|avif)$/;

export function parsePublicSlug(input: unknown): string | null {
  return typeof input === "string" &&
    input.length <= 80 &&
    PUBLIC_SLUG_PATTERN.test(input)
    ? input
    : null;
}
