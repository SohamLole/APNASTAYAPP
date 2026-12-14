import "server-only";
import { getDb } from "@/database/client";

export async function propertyAmenityOptions() {
  return getDb().amenity.findMany({
    select: { id: true, name: true, category: true },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });
}
