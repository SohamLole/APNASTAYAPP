export const LOCATION_MAX_LENGTH = 100;

export type LocationResult =
  { success: true; value: string } | { success: false; message: string };

// Shared by the homepage control and the server handoff. No HTML or SQL interpretation.
export function parseLocation(input: unknown): LocationResult {
  if (input === undefined) return { success: true, value: "" };
  if (typeof input !== "string" || input.length > LOCATION_MAX_LENGTH) {
    return {
      success: false,
      message: `Use a location of ${LOCATION_MAX_LENGTH} characters or fewer.`,
    };
  }
  const value = input.normalize("NFKC").replace(/\s+/gu, " ").trim();
  if (value.length > LOCATION_MAX_LENGTH || /[\p{Cc}\p{Cf}]/u.test(value)) {
    return {
      success: false,
      message: "Enter a city, area or neighbourhood in plain text.",
    };
  }
  return { success: true, value };
}

export function locationHref(location: string): string {
  return location ? `/pg?${new URLSearchParams({ location })}` : "/pg";
}

export type SearchParams = Record<string, string | string[] | undefined>;
export type SearchFilters = {
  location: string;
  minRent?: string;
  maxRent?: string;
  sharing: string;
  available: boolean;
  amenities: string[];
  sort: "relevance" | "price-asc" | "price-desc" | "availability";
  page: number;
};
export const PAGE_SIZE = 9;
export function rentPaise(value: string): bigint {
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(value))
    throw new Error(
      "Enter a valid rent in rupees, with at most two decimal places.",
    );
  const [whole, fraction = ""] = value.split(".");
  const paise = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (paise > 100000000n)
    throw new Error("Rent must be at most 10,00,000 rupees.");
  return paise;
}
export function parseSearch(params: SearchParams): SearchFilters {
  const allowed = [
    "location",
    "minRent",
    "maxRent",
    "sharing",
    "available",
    "amenities",
    "sort",
    "page",
  ];
  if (
    Object.keys(params).some((key) => !allowed.includes(key)) ||
    Object.values(params).some(
      (v) => Array.isArray(v) || (v?.length ?? 0) > 500,
    )
  )
    throw new Error("Check your search filters and try again.");
  const values = params as Record<string, string | undefined>;
  const location = parseLocation(values.location);
  if (!location.success) throw new Error(location.message);
  const minRent = values.minRent || undefined;
  const maxRent = values.maxRent || undefined;
  const min = minRent ? rentPaise(minRent) : undefined;
  const max = maxRent ? rentPaise(maxRent) : undefined;
  if (min !== undefined && max !== undefined && min > max)
    throw new Error("Minimum rent must not exceed maximum rent.");
  const sharing = values.sharing || "";
  const amenities = [
    ...new Set((values.amenities || "").split(",").filter(Boolean)),
  ].sort();
  if (
    (sharing && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(sharing)) ||
    sharing.length > 80 ||
    amenities.length > 12 ||
    amenities.some(
      (v) => v.length > 80 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v),
    )
  )
    throw new Error("Check your room type and amenities.");
  const sort = values.sort || "relevance";
  if (
    !["relevance", "price-asc", "price-desc", "availability"].includes(sort) ||
    (values.available && values.available !== "true")
  )
    throw new Error("Check your sorting and availability filters.");
  const page = values.page || "1";
  if (!/^[1-9]\d{0,3}$/.test(page))
    throw new Error("Choose a page between 1 and 9999.");
  return {
    location: location.value,
    minRent,
    maxRent,
    sharing,
    available: values.available === "true",
    amenities,
    sort: sort as SearchFilters["sort"],
    page: Number(page),
  };
}
export function searchHref(
  filters: SearchFilters,
  change: Partial<SearchFilters> = {},
) {
  const value = { ...filters, ...change };
  const params = new URLSearchParams();
  if (value.location) params.set("location", value.location);
  if (value.minRent) params.set("minRent", value.minRent);
  if (value.maxRent) params.set("maxRent", value.maxRent);
  if (value.sharing) params.set("sharing", value.sharing);
  if (value.available) params.set("available", "true");
  if (value.amenities.length)
    params.set("amenities", [...value.amenities].sort().join(","));
  if (value.sort !== "relevance") params.set("sort", value.sort);
  if (value.page > 1) params.set("page", String(value.page));
  return `/pg${params.size ? `?${params}` : ""}`;
}
