import "server-only";
import { randomUUID } from "node:crypto";

export function newPublicListing({
  name,
  locality,
  city,
}: {
  name: string;
  locality: string | null;
  city: string | null;
}) {
  const namePart = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 43)
    .replace(/^-|-$/g, "");
  const location = [locality, city].filter(Boolean).join(", ");
  return {
    slug: `${namePart || "pg"}-${randomUUID()}`,
    publicLocationLabel: location.length <= 160 ? location || null : city,
  };
}
