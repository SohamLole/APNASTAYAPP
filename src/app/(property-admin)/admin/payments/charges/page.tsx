import { PageHeader } from "@/frontend/components/admin/ui";
import { FinanceForm, moneyField } from "@/frontend/components/finance/ui";
import { accountName, getFinanceOptions } from "@/server/repositories/finance";
import { monthPeriod } from "@/domain/billing/domain";
export default async function Page() {
  const data = await getFinanceOptions(),
    period = monthPeriod(data.today.slice(0, 7));
  return (
    <>
      <PageHeader
        title="Create a charge"
        description="Draft an additional charge or deposit request, then review and issue it."
      />
      <section className="admin-panel form-panel">
        <FinanceForm
          fixed={{ action: "invoice.create" }}
          redirect="/admin/payments?status=DRAFT"
          submit="Create draft invoice"
          fields={[
            {
              name: "billingAccountId",
              label: "Responsible billing account",
              type: "select",
              required: true,
              options: data.accounts.map((a) => ({
                value: a.id,
                label: accountName(a),
              })),
            },
            {
              name: "tenancyId",
              label: "Occupant / stay (optional)",
              type: "select",
              options: data.stays.map((s) => ({
                value: s.id,
                label: s.tenant.user.name,
              })),
            },
            {
              name: "type",
              label: "Charge type",
              type: "select",
              required: true,
              options: [
                { value: "SECURITY_DEPOSIT", label: "Security deposit" },
                { value: "LATE_FEE", label: "Late fee" },
                { value: "ADDITIONAL_CHARGE", label: "Additional charge" },
                { value: "OTHER", label: "Other" },
              ],
            },
            moneyField,
            {
              name: "description",
              label: "Charge description",
              required: true,
            },
            {
              name: "periodStart",
              label: "Period start",
              type: "date",
              required: true,
              value: period.start,
            },
            {
              name: "periodEnd",
              label: "Period end (exclusive)",
              type: "date",
              required: true,
              value: period.end,
            },
            {
              name: "issueDate",
              label: "Issue date",
              type: "date",
              required: true,
              value: data.today,
            },
            {
              name: "dueDate",
              label: "Due date",
              type: "date",
              required: true,
              value: data.today,
            },
            { name: "notes", label: "Notes (optional)" },
          ]}
        />
      </section>
    </>
  );
}
