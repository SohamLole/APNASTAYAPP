import "server-only";
import { moveInDateSchema, visitDates } from "@/domain/discovery/visits";
import { parseSearch, type SearchParams } from "@/domain/discovery/search";
import { getEnv } from "@/server/config/env";
import { searchVisitableProperties } from "@/server/repositories/public-properties";
import { logServerError } from "@/server/security/diagnostics";

export async function findPgMatches(query: SearchParams) {
  const { today } = visitDates(getEnv().APP_TIMEZONE);
  const { location, maxRent, moveIn, page } = query;
  if (
    location === undefined &&
    maxRent === undefined &&
    moveIn === undefined &&
    page === undefined
  )
    return { status: "ready" as const, today };

  let filters: ReturnType<typeof parseSearch>;
  let date: string;
  try {
    filters = parseSearch({ location, maxRent, page });
    if (!filters.location) throw new Error("Enter a city or neighbourhood.");
    const checkedDate = moveInDateSchema.safeParse(moveIn);
    if (moveIn && (!checkedDate.success || checkedDate.data < today))
      throw new Error("Choose a move-in date of today or later.");
    date = checkedDate.data ?? "";
  } catch (error) {
    return {
      status: "invalid" as const,
      today,
      message:
        error instanceof Error ? error.message : "Check your search details.",
    };
  }
  const preferences = {
    location: filters.location,
    maxRent: filters.maxRent ?? "",
    moveIn: date,
  };
  try {
    return {
      status: "matches" as const,
      today,
      preferences,
      page: filters.page,
      ...(await searchVisitableProperties(filters)),
    };
  } catch (error) {
    logServerError("public_search_unavailable", error);
    return { status: "unavailable" as const, today };
  }
}
