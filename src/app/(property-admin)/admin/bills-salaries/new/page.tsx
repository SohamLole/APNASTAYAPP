import { PageHeader } from "@/frontend/components/admin/ui";
import { FinanceForm, moneyField } from "@/frontend/components/finance/ui";
import { getFinanceOptions } from "@/server/repositories/finance";
import { monthPeriod } from "@/domain/billing/domain";
export default async function Page() {
  const data = await getFinanceOptions(),
    period = monthPeriod(data.today.slice(0, 7));
  return (
    <>
      <PageHeader
        title="Add a payable"
        description="Create an unpaid bill or a named salary obligation."
      />
      <section className="admin-panel form-panel">
        <h2>Vendor or utility bill</h2>
        <FinanceForm
          fixed={{ action: "bill.create" }}
          submit="Create bill"
          redirect="/admin/bills-salaries"
          fields={[
            moneyField,
            { name: "vendor", label: "Vendor", required: true },
            {
              name: "categoryCode",
              label: "Bill category",
              type: "select",
              required: true,
              options: data.categories
                .filter((c) => c.code !== "SALARY")
                .map((c) => ({ value: c.code, label: c.name })),
            },
            { name: "description", label: "Description", required: true },
            { name: "reference", label: "Bill reference (optional)" },
            {
              name: "periodStart",
              label: "Billing period start",
              type: "date",
              value: period.start,
              required: true,
            },
            {
              name: "periodEnd",
              label: "Billing period end (exclusive)",
              type: "date",
              value: period.end,
              required: true,
            },
            {
              name: "issueDate",
              label: "Bill issue date",
              type: "date",
              value: data.today,
              required: true,
            },
            {
              name: "dueDate",
              label: "Bill due date",
              type: "date",
              value: data.today,
              required: true,
            },
          ]}
        />
      </section>
      <section className="admin-panel form-panel">
        <h2>Salary obligation</h2>
        {data.staff.length ? (
          <FinanceForm
            fixed={{ action: "salary.create" }}
            submit="Create salary obligation"
            redirect="/admin/bills-salaries"
            fields={[
              {
                name: "staffId",
                label: "Staff payee",
                type: "select",
                required: true,
                options: data.staff.map((s) => ({
                  value: s.id,
                  label: `${s.name} · ${s.roleLabel}`,
                })),
              },
              {
                name: "month",
                label: "Pay month",
                type: "month",
                required: true,
                value: data.today.slice(0, 7),
              },
              {
                ...moneyField,
                name: "gross",
                label: "Gross payable (INR rupees)",
              },
              {
                ...moneyField,
                name: "deductions",
                label: "Deductions (INR rupees)",
                value: "0",
              },
              {
                name: "reason",
                label: "Deduction reason (required if deductions apply)",
              },
              {
                name: "dueDate",
                label: "Salary due date",
                type: "date",
                required: true,
                value: data.today,
              },
            ]}
          />
        ) : (
          <p>Add a staff payee below to create a salary obligation.</p>
        )}
      </section>
      <details className="finance-disclosure">
        <summary>Add a finance staff payee</summary>
        <FinanceForm
          fixed={{ action: "staff.create" }}
          fields={[
            { name: "name", label: "Staff name", required: true },
            { name: "roleLabel", label: "Staff role", required: true },
          ]}
          submit="Add staff payee"
        />
      </details>
    </>
  );
}
