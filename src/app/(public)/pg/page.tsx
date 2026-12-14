import { PGSearchPage } from "@/frontend/components/discovery/pg-search-page";
import type { SearchParams } from "@/domain/discovery/search";
import { redirect } from "next/navigation";
import { parsePublicSlug } from "@/domain/discovery/public-property";
export const metadata = {
  title: "Find a PG",
  robots: { index: false, follow: true },
  alternates: { canonical: "/pg" },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const legacy = parsePublicSlug(params.property);
  if (legacy) redirect(`/pg/${legacy}`);
  return <PGSearchPage params={params} />;
}
