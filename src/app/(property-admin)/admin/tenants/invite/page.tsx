import { requirePortal } from "@/server/authorization/guards";
import { PageHeader } from "@/frontend/components/admin/ui";
import { MutationForm } from "@/frontend/components/admin/mutation-form";
export default async function Page() {
  await requirePortal("admin");
  return (
    <>
      <PageHeader
        title="Invite a tenant"
        description="Start a resident’s stay with a secure invitation to their email."
      />
      <section className="admin-panel form-panel">
        <h2>Resident details</h2>
        <p className="admin-help">
          The resident verifies their email and sets their own password. After
          inviting them, create a booking to plan their bed and arrival.
        </p>
        <MutationForm
          endpoint="/api/admin/invitations"
          submit="Send invitation"
          redirect="/admin/tenants?status=pending"
          fields={[
            { name: "name", label: "Full name", required: true },
            { name: "email", label: "Email", type: "email", required: true },
            {
              name: "phone",
              label: "Mobile",
              type: "tel",
              pattern: "\\+[1-9][0-9]{7,14}",
              hint: "Include country code, for example +91.",
            },
            {
              name: "expectedCheckIn",
              label: "Expected check-in",
              type: "date",
            },
            {
              name: "expectedCheckoutDate",
              label: "Expected checkout",
              type: "date",
            },
            {
              name: "payerType",
              label: "Rent payer",
              type: "select",
              options: [
                { value: "TENANT", label: "Tenant" },
                { value: "CORPORATE", label: "Corporate" },
                { value: "SPLIT", label: "Split" },
              ],
            },
          ]}
        />
      </section>
    </>
  );
}
