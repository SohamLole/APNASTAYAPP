import { BusinessHeader } from "@/frontend/components/super-admin/ui";
import { PropertySetupForm } from "@/frontend/components/partner/property-setup-form";
import { requireSuperAdmin } from "@/server/authorization/guards";
import { propertyAmenityOptions } from "@/server/repositories/property-configuration";

export default async function Page() {
  await requireSuperAdmin();
  const amenities = await propertyAmenityOptions();
  return (
    <div className="sa-page narrow">
      <BusinessHeader
        eyebrow="Owned portfolio"
        title="Create an APNASTAY property"
        description="Set up the property, finance policy and room layout. New PGs are published automatically."
      />
      <section className="sa-panel">
        <h2>Property and finance configuration</h2>
        <p className="sa-note">
          Ownership is fixed to APNASTAY. Select the physical beds and set
          monthly rent, daily rent, deposit and maintenance before creating the
          property.
        </p>
        <PropertySetupForm mode="APNASTAY" amenities={amenities} />
      </section>
    </div>
  );
}
