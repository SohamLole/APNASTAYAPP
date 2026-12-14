import "server-only";
import { developmentLoginEnabled } from "@/server/auth/development";
import { financeSchema } from "@/domain/billing/schemas";
import { date, day, monthPeriod, shiftDays } from "@/domain/billing/domain";
import { createInvoice, financeContext, type Tx } from "../finance/core";
import { executeFinance } from "../finance/posting";
import { rupeesInput } from "@/shared/money";

// A one-time additive fixture batch. Reseeding never rewrites financial history.
export async function seedDevelopmentFinance(
  tx: Tx,
  id: (key: string) => string,
) {
  if (!developmentLoginEnabled())
    throw new Error("Development fixtures unavailable.");
  const propertyId = id("property-0"),
    actorId = id("user-2"),
    marker = id("finance-fixture-v1");
  if (
    await tx.financeCommand.findUnique({
      where: { propertyId_key: { propertyId, key: marker } },
    })
  )
    return;
  if (!(await tx.propertyFinanceSettings.findUnique({ where: { propertyId } })))
    await tx.propertyFinanceSettings.create({
      data: { propertyId, proration: "FULL_MONTH", dueDay: 5 },
    });
  const c = await financeContext(tx, propertyId, actorId),
    period = monthPeriod(c.today.slice(0, 7));
  const command = async (key: string, input: Record<string, unknown>) =>
    executeFinance(
      tx,
      c,
      financeSchema.parse({ ...input, key: id(`finance-${key}`) }),
    );
  const split = await tx.tenancy.findUniqueOrThrow({
    where: { id: id("tenancy") },
    include: { responsibilities: true },
  });
  if (!(await tx.tenancyRentTerm.count({ where: { tenancyId: split.id } }))) {
    const starts = split.responsibilities
      .map((r) => day(r.validFrom))
      .sort()
      .at(-1)!;
    await tx.tenancyRentTerm.create({
      data: {
        tenancyId: split.id,
        monthlyRentPaise: split.responsibilities.reduce(
          (s, r) => s + r.monthlyAmountPaise,
          0n,
        ),
        effectiveFrom: date(starts),
        source: "FICTIONAL_EXISTING_AGREEMENT",
      },
    });
  }
  const miraAccount = await tx.billingAccount.upsert({
    where: { tenantId: id("admin-tenant-mira") },
    create: { tenantId: id("admin-tenant-mira") },
    update: {},
  });
  const mira = await tx.tenancy.findUniqueOrThrow({
    where: { id: id("admin-stay-mira") },
  });
  if (!(await tx.tenancyRentTerm.count({ where: { tenancyId: mira.id } }))) {
    await tx.tenancyBillingResponsibility.create({
      data: {
        tenancyId: mira.id,
        billingAccountId: miraAccount.id,
        monthlyAmountPaise: 1200000n,
        validFrom: mira.actualCheckInDate!,
      },
    });
    await tx.tenancyRentTerm.create({
      data: {
        tenancyId: mira.id,
        monthlyRentPaise: 1200000n,
        effectiveFrom: mira.actualCheckInDate!,
        source: "FICTIONAL_TENANT_AGREEMENT",
      },
    });
    await tx.tenancy.update({
      where: { id: mira.id },
      data: { payerType: "TENANT" },
    });
  }
  // A completed corporate stay adds no occupied bed to the established operations fixture.
  const historicalStart = shiftDays(period.start, -20),
    historicalEnd = shiftDays(period.start, 1);
  await tx.user.create({
    data: {
      id: id("finance-alumni-user"),
      name: "DEV Corporate Resident Asha",
      email: "dev-finance-asha@example.invalid",
      status: "ENABLED",
      emailVerified: true,
      isDevelopmentFixture: true,
      tenantProfile: {
        create: {
          id: id("finance-alumni-tenant"),
          tenancies: {
            create: {
              id: id("finance-alumni-stay"),
              propertyId,
              payerType: "CORPORATE",
              lifecycle: "CHECKED_OUT",
              startedAt: date(historicalStart),
              endedAt: date(historicalEnd),
              actualCheckInDate: date(historicalStart),
              actualCheckoutDate: date(historicalEnd),
            },
          },
        },
      },
    },
  });
  await tx.tenancyBillingResponsibility.create({
    data: {
      tenancyId: id("finance-alumni-stay"),
      billingAccountId: id("company-billing"),
      monthlyAmountPaise: 1500000n,
      validFrom: date(historicalStart),
    },
  });
  await tx.tenancyRentTerm.create({
    data: {
      tenancyId: id("finance-alumni-stay"),
      monthlyRentPaise: 1500000n,
      effectiveFrom: date(historicalStart),
      source: "FICTIONAL_CORPORATE_AGREEMENT",
    },
  });
  const invoice = async (
    key: string,
    tenancyId: string,
    accountId: string,
    amount: bigint,
    type: "RENT" | "SECURITY_DEPOSIT" | "ADDITIONAL_CHARGE" = "RENT",
  ) =>
    createInvoice(tx, c, {
      tenancyId,
      billingAccountId: accountId,
      type,
      amountPaise: amount,
      periodStart: period.start,
      periodEnd: period.end,
      issueDate: period.start,
      dueDate: period.start,
      description: `DEV fixture ${key}`,
      notes: "FICTIONAL DEVELOPMENT RECORD",
      ...(type === "RENT"
        ? {
            generationKey: `${tenancyId}:${period.start.slice(0, 7)}:RENT:${accountId}`,
          }
        : {}),
    });
  const corporateShare = split.responsibilities.find(
    (r) => r.billingAccountId === id("company-billing"),
  )!.monthlyAmountPaise;
  const tenantShare = split.responsibilities.find(
    (r) => r.billingAccountId === id("tenant-billing"),
  )!.monthlyAmountPaise;
  const companyInvoice = await invoice(
    "split corporate rent",
    split.id,
    id("company-billing"),
    corporateShare,
  );
  const tenantInvoice = await invoice(
    "split tenant rent",
    split.id,
    id("tenant-billing"),
    tenantShare,
  );
  const miraInvoice = await invoice(
    "tenant rent",
    mira.id,
    miraAccount.id,
    1200000n,
  );
  await invoice(
    "corporate rent",
    id("finance-alumni-stay"),
    id("company-billing"),
    1500000n,
  );
  const deposit = await invoice(
    "corporate-paid security deposit",
    split.id,
    id("tenant-billing"),
    1000000n,
    "SECURITY_DEPOSIT",
  );
  const other = await invoice(
    "additional service",
    mira.id,
    miraAccount.id,
    25000n,
    "ADDITIONAL_CHARGE",
  );
  await command("tenant-payment", {
    action: "payment.record",
    payerBillingAccountId: id("tenant-billing"),
    amount: rupeesInput(tenantShare),
    date: c.today,
    method: "UPI_MANUAL",
    reference: "DEV-MANUAL-TENANT",
    notes: "FICTIONAL DEVELOPMENT PAYMENT",
    allocations: [
      { invoiceId: tenantInvoice.id, amount: rupeesInput(tenantShare) },
    ],
  });
  await command("corporate-payment", {
    action: "payment.record",
    payerBillingAccountId: id("company-billing"),
    amount: "13000",
    date: c.today,
    method: "BANK_TRANSFER",
    reference: "DEV-MANUAL-COMPANY",
    notes: "FICTIONAL DEVELOPMENT PAYMENT",
    allowThirdParty: true,
    allocations: [
      {
        invoiceId: companyInvoice.id,
        amount: rupeesInput(corporateShare / 2n),
      },
      { invoiceId: deposit.id, amount: "10000" },
    ],
  });
  await command("mira-payment", {
    action: "payment.record",
    payerBillingAccountId: miraAccount.id,
    amount: "12250",
    date: c.today,
    method: "CASH",
    reference: "DEV-CASH",
    notes: "FICTIONAL DEVELOPMENT PAYMENT",
    allocations: [
      { invoiceId: miraInvoice.id, amount: "12000" },
      { invoiceId: other.id, amount: "250" },
    ],
  });
  await command("expense", {
    action: "expense.create",
    amount: "1500.50",
    date: c.today,
    categoryCode: "SUPPLIES",
    payee: "DEV Supplies Vendor",
    description: "Fictional cleaning supplies",
    method: "CASH",
    reference: "DEV-EXPENSE",
  });
  await command("bill", {
    action: "bill.create",
    amount: "2400",
    categoryCode: "ELECTRICITY",
    vendor: "DEV Utility Provider",
    description: "Fictional electricity bill",
    periodStart: period.start,
    periodEnd: period.end,
    issueDate: period.start,
    dueDate: c.today,
    reference: "DEV-UTILITY",
  });
  await command("staff", {
    action: "staff.create",
    name: "DEV Staff Meena",
    roleLabel: "Property caretaker",
  });
  const staff = await tx.staffPayee.findFirstOrThrow({
    where: { propertyId, name: "DEV Staff Meena" },
  });
  await command("salary", {
    action: "salary.create",
    staffId: staff.id,
    month: period.start.slice(0, 7),
    dueDate: shiftDays(period.end, -1),
    gross: "18000",
    deductions: "0",
  });
  await tx.financeCommand.create({
    data: {
      propertyId,
      actorId,
      key: marker,
      action: "fixture.seed",
      fingerprint: "fictional-development-finance-v1",
      result: { seeded: true },
    },
  });
}
