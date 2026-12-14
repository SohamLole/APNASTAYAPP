import { PageHeader, Day, Empty } from "@/frontend/components/admin/ui";
import { FinanceForm } from "@/frontend/components/finance/ui";
import { RentTermForm } from "@/frontend/components/finance/rent-term-form";
import { getFinanceOptions, accountName } from "@/server/repositories/finance";
import { formatPaise } from "@/shared/money";
import { day, monthPeriod } from "@/domain/billing/domain";
export default async function Page() {
  const data = await getFinanceOptions();
  return (
    <>
      <PageHeader
        title="Rent agreements & generation"
        description="Preserve agreed rent and exact payer responsibility for every stay."
      />
      <section className="admin-panel">
        <h2>Monthly generation</h2>
        {data.settings ? (
          <p className="admin-help">
            Configured rule:{" "}
            {data.settings.proration === "FULL_MONTH"
              ? "Full month for any occupied portion of a month"
              : "Daily proration by calendar days; checkout date excluded"}
            . Due day: {data.settings.dueDay}. Business timezone:{" "}
            {data.settings.timeZone}.
          </p>
        ) : (
          <>
            <p className="finance-notice">
              Select the property&apos;s business rule before generating rent.
              This configuration is explicit and is not a statement of legal
              policy.
            </p>
            <FinanceForm
              fixed={{ action: "rent.configure" }}
              fields={[
                {
                  name: "proration",
                  label: "Partial-month rent rule",
                  type: "select",
                  required: true,
                  options: [
                    {
                      value: "FULL_MONTH",
                      label: "Full month for any occupied portion",
                    },
                    {
                      value: "DAILY_PRORATION",
                      label: "Daily proration by calendar days",
                    },
                  ],
                },
                {
                  name: "dueDay",
                  label: "Monthly due day",
                  type: "number",
                  min: 1,
                  max: 28,
                  value: 5,
                  required: true,
                },
              ]}
              numeric={["dueDay"]}
              submit="Configure rent rule"
            />
          </>
        )}
        {data.settings && (
          <FinanceForm
            fixed={{ action: "rent.generate" }}
            fields={[
              {
                name: "month",
                label: "Rent month",
                type: "month",
                value: data.today.slice(0, 7),
                required: true,
              },
            ]}
            submit="Generate rent"
          />
        )}
        <p className="admin-help">
          Generation can be repeated safely. It creates one obligation per stay,
          month and responsible account. Stays without an agreed rate are
          reported for setup. Arrears generated today are due no earlier than
          today.
        </p>
      </section>
      <section className="admin-panel">
        <h2>Agreed rent by stay</h2>
        {!data.stays.length && (
          <Empty title="No stays to configure">
            Create a tenant stay through the existing invitation and booking
            workflow.
          </Empty>
        )}
        {data.stays.map((s) => (
          <details className="finance-disclosure" key={s.id}>
            <summary>
              {s.tenant.user.name} ·{" "}
              {s.rentTerms[0]
                ? formatPaise(s.rentTerms[0].monthlyRentPaise)
                : "Agreement needed"}
            </summary>
            {s.rentTerms.map((t) => (
              <p key={t.id}>
                {formatPaise(t.monthlyRentPaise)} monthly ·{" "}
                <Day value={t.effectiveFrom} />{" "}
                {t.effectiveUntil && (
                  <>
                    until <Day value={t.effectiveUntil} /> (exclusive)
                  </>
                )}
              </p>
            ))}
            {s.responsibilities.map((r) => (
              <p key={`${r.billingAccountId}:${day(r.validFrom)}`}>
                {accountName(r.billingAccount)} ·{" "}
                {formatPaise(r.monthlyAmountPaise)} monthly ·{" "}
                <Day value={r.validFrom} />
                {r.validUntil && (
                  <>
                    {" "}
                    to <Day value={r.validUntil} />
                  </>
                )}
              </p>
            ))}
            <RentTermForm
              tenancyId={s.id}
              effectiveFrom={
                s.rentTerms.length
                  ? monthPeriod(data.today.slice(0, 7)).end
                  : s.actualCheckInDate
                    ? day(s.actualCheckInDate)
                    : data.today
              }
              accounts={data.accounts.map((a) => ({
                id: a.id,
                name: accountName(a),
              }))}
            />
          </details>
        ))}
      </section>
    </>
  );
}
