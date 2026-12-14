import { PropertySetupForm } from "@/frontend/components/partner/property-setup-form";
import { propertyAmenityOptions } from "@/server/repositories/property-configuration";
import { partnerActor } from "@/server/services/partners/scope";
export default async function Page() {
  const actor = await partnerActor("OWNER");
  const listingOnly = actor.serviceMode === "LISTING_ONLY";
  const amenities = await propertyAmenityOptions();
  return (
    <div className="partner-page">
      <header className="portal-page-header">
        <p className="eyebrow">Properties</p>
        <h1>Build your PG property</h1>
        <p>
          {listingOnly
            ? "Add the location, rooms, prices and available beds visitors can enquire about."
            : "Define the licensed capacity, room layout, beds and prices before the property enters operations."}
        </p>
      </header>
      <PropertySetupForm amenities={amenities} listingOnly={listingOnly} />
    </div>
  );
}
