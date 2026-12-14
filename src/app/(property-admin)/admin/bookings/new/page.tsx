import { requirePortal } from "@/server/authorization/guards";
import { getBookingOptions } from "@/server/repositories/admin";
import { PageHeader } from "@/frontend/components/admin/ui";
import { BookingForm } from "@/frontend/components/admin/booking-form";
export default async function Page() {
  await requirePortal("admin");
  const options = await getBookingOptions();
  return (
    <>
      <PageHeader
        title="Create booking"
        description="Plan a resident’s arrival and select suitable inventory."
        action={{ href: "/admin/tenants/invite", label: "Invite tenant" }}
      />
      <section className="admin-panel form-panel">
        <BookingForm options={options} />
      </section>
    </>
  );
}
