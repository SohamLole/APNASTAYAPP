import { requirePropertyAdmin } from "@/server/authorization/guards";
import { PageHeader } from "@/frontend/components/admin/ui";
export default async function Page() {
  const scope = await requirePropertyAdmin();
  const controller =
    scope.ownershipType === "PARTNER" ? "partner owner" : "Super Admin";
  return (
    <>
      <PageHeader
        title="Governed property layout"
        description={`The ${controller} controls buildings, rooms or flats, beds and commercial pricing. Property Admins operate occupancy without changing that layout.`}
        action={{ href: "/admin/occupancy", label: "Back to occupancy" }}
      />
      <section className="admin-card">
        <h2>Layout changes are locked for Property Admins</h2>
        <p>
          Use Rooms & Occupancy to assign residents and operate the PG. Ask the{" "}
          {controller} to update physical beds, prices, deposits or maintenance
          charges.
        </p>
      </section>
    </>
  );
}
