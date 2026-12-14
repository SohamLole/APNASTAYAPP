import "server-only";
import type { Prisma, InvoiceType } from "@/generated/prisma/client";
import { writeAudit } from "@/server/audit/service";
import { AccessError, OperationError } from "@/server/security/errors";
import { date, day, todayIn } from "@/domain/billing/domain";
export type Tx = Prisma.TransactionClient;
export type FinanceContext = {
  propertyId: string;
  actorId: string;
  today: string;
};
export function financeAudit(
  tx: Tx,
  c: FinanceContext,
  action: Parameters<typeof writeAudit>[1]["action"],
  subjectType: Parameters<typeof writeAudit>[1]["subjectType"],
  subjectId: string,
) {
  return writeAudit(tx, {
    action,
    subjectType,
    subjectId,
    actorId: c.actorId,
    propertyId: c.propertyId,
  });
}
export async function financeContext(
  tx: Tx,
  propertyId: string,
  actorId: string,
): Promise<FinanceContext> {
  const settings = await tx.propertyFinanceSettings.findUnique({
    where: { propertyId },
  });
  return { propertyId, actorId, today: todayIn(settings?.timeZone) };
}
export const scopedAccountWhere = (propertyId: string) => ({
  OR: [
    { tenant: { tenancies: { some: { propertyId } } } },
    { responsibilities: { some: { tenancy: { propertyId } } } },
  ],
});
export async function scopedAccount(tx: Tx, c: FinanceContext, id: string) {
  const row = await tx.billingAccount.findFirst({
    where: { id, ...scopedAccountWhere(c.propertyId) },
    select: {
      id: true,
      tenantId: true,
      corporateAccountId: true,
      currency: true,
    },
  });
  if (!row) throw new AccessError(404);
  return row;
}
export async function scopedInvoice(tx: Tx, c: FinanceContext, id: string) {
  const row = await tx.invoice.findFirst({
    where: { id, propertyId: c.propertyId },
    include: { balance: true },
  });
  if (!row) throw new AccessError(404);
  return row;
}
export async function scopedPayment(tx: Tx, c: FinanceContext, id: string) {
  const row = await tx.payment.findFirst({
    where: { id, propertyId: c.propertyId },
    include: { balance: true },
  });
  if (!row) throw new AccessError(404);
  return row;
}
export function actualDate(c: FinanceContext, value: string) {
  if (value > c.today)
    throw new OperationError(
      "Received and paid dates cannot be in the future.",
    );
  return date(value);
}
export async function referenceNumber(
  tx: Tx,
  c: FinanceContext,
  kind: "INV" | "REC",
  on: string,
) {
  const property = await tx.property.findUniqueOrThrow({
    where: { id: c.propertyId },
    select: { code: true },
  });
  const year = Number(on.slice(0, 4));
  const sequence = await tx.financeSequence.upsert({
    where: { propertyId_year_kind: { propertyId: c.propertyId, year, kind } },
    create: { propertyId: c.propertyId, year, kind, nextValue: 1 },
    update: { nextValue: { increment: 1 } },
  });
  return `APS-${property.code}-${kind}-${year}-${String(sequence.nextValue).padStart(6, "0")}`;
}
export async function createInvoice(
  tx: Tx,
  c: FinanceContext,
  data: {
    billingAccountId: string;
    tenancyId?: string;
    type: InvoiceType;
    periodStart: string;
    periodEnd: string;
    issueDate: string;
    dueDate: string;
    description: string;
    amountPaise: bigint;
    notes?: string;
    generationKey?: string;
  },
  issue = true,
) {
  await scopedAccount(tx, c, data.billingAccountId);
  if (
    data.tenancyId &&
    !(await tx.tenancy.findFirst({
      where: { id: data.tenancyId, propertyId: c.propertyId },
      select: { id: true },
    }))
  )
    throw new AccessError(404);
  if (data.periodStart >= data.periodEnd || data.dueDate < data.issueDate)
    throw new OperationError(
      "Check billing period and due date. Period end is exclusive.",
    );
  const row = await tx.invoice.create({
    data: {
      propertyId: c.propertyId,
      createdBy: c.actorId,
      billingAccountId: data.billingAccountId,
      tenancyId: data.tenancyId,
      invoiceNumber: await referenceNumber(tx, c, "INV", data.issueDate),
      type: data.type,
      totalPaise: data.amountPaise,
      periodStart: date(data.periodStart),
      periodEnd: date(data.periodEnd),
      issueDate: date(data.issueDate),
      dueDate: date(data.dueDate),
      notes: data.notes,
      generationKey: data.generationKey,
      lines: {
        create: {
          description: data.description,
          category: data.type,
          unitAmountPaise: data.amountPaise,
          totalPaise: data.amountPaise,
        },
      },
    },
  });
  await financeAudit(tx, c, "INVOICE_CREATED", "Invoice", row.id);
  if (issue) await issueInvoice(tx, c, row.id);
  return row;
}
export async function issueInvoice(tx: Tx, c: FinanceContext, id: string) {
  const row = await scopedInvoice(tx, c, id);
  if (row.state !== "DRAFT")
    throw new OperationError("Only a draft invoice can be issued.");
  await tx.invoice.update({
    where: { id },
    data: { state: "ISSUED", finalizedAt: new Date() },
  });
  await financeAudit(tx, c, "INVOICE_ISSUED", "Invoice", id);
}
export { date, day };
