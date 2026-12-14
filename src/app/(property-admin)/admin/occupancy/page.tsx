import { requirePortal } from "@/server/authorization/guards";
import { getAdminInventory } from "@/server/repositories/admin";
import { PageHeader } from "@/frontend/components/admin/ui";
import { OccupancySummary } from "@/frontend/components/admin/occupancy-summary";
import { OccupancyMap } from "@/frontend/components/admin/occupancy-map";
export default async function Page() {
  await requirePortal("admin");
  const inventory = await getAdminInventory();
  return (
    <>
      <PageHeader
        title="Rooms & Occupancy"
        description="Every room. Every bed. One clear picture."
      />
      <OccupancySummary summary={inventory.summary} />
      <OccupancyMap inventory={inventory} />
    </>
  );
}
