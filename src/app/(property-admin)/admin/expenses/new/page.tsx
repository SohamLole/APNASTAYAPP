import { PageHeader } from "@/frontend/components/admin/ui";
import {
  FinanceForm,
  moneyField,
  methodField,
  referenceField,
} from "@/frontend/components/finance/ui";
import { getFinanceOptions } from "@/server/repositories/finance";
export default async function Page() {
  const data = await getFinanceOptions();
  return (
    <>
      <PageHeader
        title="Add expense"
        description="Record a property outflow after payment has been made."
      />
      <section className="admin-panel form-panel">
        <FinanceForm
          fixed={{ action: "expense.create" }}
          submit="Save expense"
          redirect="/admin/expenses"
          fields={[
            moneyField,
            {
              name: "categoryCode",
              label: "Expense category",
              type: "select",
              required: true,
              options: data.categories
                .filter((c) => c.code !== "SALARY")
                .map((c) => ({ value: c.code, label: c.name })),
            },
            {
              name: "date",
              label: "Payment date",
              type: "date",
              required: true,
              value: data.today,
            },
            { name: "payee", label: "Vendor / payee", required: true },
            { name: "description", label: "Description", required: true },
            methodField,
            referenceField,
            { name: "notes", label: "Notes (optional)" },
          ]}
        />
        <p className="admin-help">
          Receipt attachments will be available when secure document storage is
          enabled. Keep the original receipt in your existing records.
        </p>
      </section>
    </>
  );
}
