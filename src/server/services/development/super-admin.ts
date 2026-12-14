import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { developmentLoginEnabled } from "@/server/auth/development";
import { date, monthPeriod, shiftDays, todayIn } from "@/domain/billing/domain";
import { financeSchema } from "@/domain/billing/schemas";
import { createInvoice, financeContext } from "../finance/core";
import { executeFinance } from "../finance/posting";

// Additive fictional records that make the business comparison useful.
export async function seedSuperAdminFixtures(
  tx: Prisma.TransactionClient,
  id: (key: string) => string,
) {
  if (!developmentLoginEnabled())
    throw new Error("Development fixtures unavailable.");
  const propertyId = id("property-2");
  const adminId = id("super-admin-fixture-admin-2");
  await tx.user.upsert({
    where: { id: adminId },
    create: {
      id: adminId,
      name: "DEV Property Admin Nikhil",
      email: "dev-property-admin-nikhil@example.invalid",
      internalRole: "PROPERTY_ADMIN",
      status: "ENABLED",
      emailVerified: true,
      isDevelopmentFixture: true,
    },
    update: {},
  });
  await tx.propertyAdminAssignment.upsert({
    where: { userId: adminId },
    create: { userId: adminId, propertyId },
    update: {},
  });

  const residentUserId = id("super-admin-fixture-resident-user");
  const tenantId = id("super-admin-fixture-resident");
  const tenancyId = id("super-admin-fixture-stay");
  const today = todayIn();
  await tx.user.upsert({
    where: { id: residentUserId },
    create: {
      id: residentUserId,
      name: "DEV Resident Rhea",
      email: "dev-resident-rhea@example.invalid",
      status: "ENABLED",
      emailVerified: true,
      isDevelopmentFixture: true,
    },
    update: {},
  });
  await tx.tenantProfile.upsert({
    where: { id: tenantId },
    create: { id: tenantId, userId: residentUserId },
    update: {},
  });
  await tx.tenancy.upsert({
    where: { id: tenancyId },
    create: {
      id: tenancyId,
      tenantId,
      propertyId,
      lifecycle: "ACTIVE",
      payerType: "TENANT",
      expectedCheckIn: date(shiftDays(today, -35)),
      actualCheckInDate: date(shiftDays(today, -35)),
      startedAt: date(shiftDays(today, -35)),
      expectedCheckoutDate: date(shiftDays(today, 12)),
    },
    update: {},
  });
  await tx.bedAssignment.upsert({
    where: { id: id("super-admin-fixture-bed-assignment") },
    create: {
      id: id("super-admin-fixture-bed-assignment"),
      tenancyId,
      bedId: id("bed-2-0"),
      startsOn: date(shiftDays(today, -35)),
    },
    update: {},
  });
  await tx.propertyFinanceSettings.upsert({
    where: { propertyId },
    create: { propertyId, proration: "FULL_MONTH", dueDay: 5 },
    update: {},
  });
  const account = await tx.billingAccount.upsert({
    where: { tenantId },
    create: { tenantId },
    update: {},
  });
  await tx.tenancyBillingResponsibility.upsert({
    where: { id: id("super-admin-fixture-responsibility") },
    create: {
      id: id("super-admin-fixture-responsibility"),
      tenancyId,
      billingAccountId: account.id,
      monthlyAmountPaise: 900000n,
      validFrom: date(shiftDays(today, -35)),
    },
    update: {},
  });
  await tx.tenancyRentTerm.upsert({
    where: { id: id("super-admin-fixture-rent-term") },
    create: {
      id: id("super-admin-fixture-rent-term"),
      tenancyId,
      monthlyRentPaise: 900000n,
      effectiveFrom: date(shiftDays(today, -35)),
      source: "FICTIONAL_TENANT_AGREEMENT",
    },
    update: {},
  });

  await tx.operationalRequest.upsert({
    where: { id: id("super-admin-fixture-urgent-maintenance") },
    create: {
      id: id("super-admin-fixture-urgent-maintenance"),
      propertyId,
      kind: "MAINTENANCE",
      title: "DEV urgent water supply check",
      description:
        "Fictional operational issue for the Super Admin comparison.",
      category: "PLUMBING",
      priority: "URGENT",
      status: "OPEN",
      createdBy: adminId,
      maintenance: { create: {} },
    },
    update: {},
  });
  await tx.operationalRequest.upsert({
    where: { id: id("super-admin-fixture-complaint") },
    create: {
      id: id("super-admin-fixture-complaint"),
      propertyId,
      kind: "COMPLAINT",
      title: "DEV common-area service concern",
      description: "Fictional complaint detail.",
      category: "SERVICE",
      priority: "HIGH",
      status: "UNDER_REVIEW",
      createdBy: adminId,
      complaint: { create: {} },
    },
    update: {},
  });

  const marker = id("super-admin-finance-fixture-v1");
  if (
    await tx.financeCommand.findUnique({
      where: { propertyId_key: { propertyId, key: marker } },
    })
  )
    return;
  const context = await financeContext(tx, propertyId, adminId);
  const period = monthPeriod(context.today.slice(0, 7));
  const invoice = await createInvoice(tx, context, {
    tenancyId,
    billingAccountId: account.id,
    type: "RENT",
    amountPaise: 900000n,
    periodStart: period.start,
    periodEnd: period.end,
    issueDate: period.start,
    dueDate: period.start,
    description: "DEV fixture monthly rent",
    notes: "FICTIONAL DEVELOPMENT RECORD",
    generationKey: `${tenancyId}:${period.start.slice(0, 7)}:RENT:${account.id}`,
  });
  const command = async (key: string, input: Record<string, unknown>) =>
    executeFinance(
      tx,
      context,
      financeSchema.parse({ ...input, key: id(`super-admin-finance-${key}`) }),
    );
  await command("partial-payment", {
    action: "payment.record",
    payerBillingAccountId: account.id,
    amount: "6000",
    date: context.today,
    method: "BANK_TRANSFER",
    reference: "DEV-RHEA-PARTIAL",
    notes: "FICTIONAL DEVELOPMENT PAYMENT",
    allocations: [{ invoiceId: invoice.id, amount: "6000" }],
  });
  await command("operating-expense", {
    action: "expense.create",
    amount: "2250",
    date: context.today,
    categoryCode: "SUPPLIES",
    payee: "DEV Operations Vendor",
    description: "Fictional property operating supplies",
    method: "BANK_TRANSFER",
    reference: "DEV-P2-EXPENSE",
  });
  await tx.financeCommand.create({
    data: {
      propertyId,
      actorId: adminId,
      key: marker,
      action: "fixture.seed",
      fingerprint: "fictional-super-admin-finance-v1",
      result: { seeded: true },
    },
  });
}
