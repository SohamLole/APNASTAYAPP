import { BusinessHeader } from "@/frontend/components/super-admin/ui";
import { PropertyEditForm } from "@/frontend/components/super-admin/forms";
import { getSuperAdminProperty } from "@/server/repositories/super-admin";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const data = await getSuperAdminProperty((await params).id);
  return (
    <div className="sa-page narrow">
      <BusinessHeader
        eyebrow="Property configuration"
        title={`Edit ${data.property.name}`}
        description="Update property details, public listing visibility and finance policy."
      />
      <section className="sa-panel">
        <PropertyEditForm property={data.property} />
      </section>
    </div>
  );
}
