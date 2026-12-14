import { z } from "zod";
import { inr, maximumPaise } from "@/shared/money";
export const amountInput = z
  .string()
  .regex(/^\d{1,9}(\.\d{1,2})?$/)
  .refine(
    (v) => inr(v).paise > 0n && inr(v).paise <= maximumPaise,
    "Enter a positive rupee amount.",
  );
const zeroAmount = z.string().regex(/^\d{1,9}(\.\d{1,2})?$/);
const id = z.uuid(),
  day = z.iso.date(),
  month = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
const text = z.string().trim().min(1).max(160);
const reason = z.string().trim().min(3).max(500);
const reference = z.string().trim().max(160).optional();
const notes = z.string().trim().max(1000).optional();
export const methods = [
  "CASH",
  "BANK_TRANSFER",
  "UPI_MANUAL",
  "CHEQUE",
  "OTHER",
] as const;
const method = z.enum(methods);
const common = { key: z.uuid() };
const allocations = z
  .array(z.object({ invoiceId: id, amount: amountInput }).strict())
  .max(100)
  .refine(
    (a) => new Set(a.map((v) => v.invoiceId)).size === a.length,
    "Select each invoice once.",
  );
export const financeSchema = z.discriminatedUnion("action", [
  z.object({ ...common, action: z.literal("rent.generate"), month }).strict(),
  z
    .object({
      ...common,
      action: z.literal("rent.configure"),
      proration: z.enum(["FULL_MONTH", "DAILY_PRORATION"]),
      dueDay: z.number().int().min(1).max(28),
    })
    .strict(),
  z
    .object({
      ...common,
      action: z.literal("rent.term"),
      tenancyId: id,
      effectiveFrom: day,
      amount: amountInput,
      responsibilities: z
        .array(z.object({ billingAccountId: id, amount: amountInput }).strict())
        .min(1)
        .max(2),
      reason,
    })
    .strict(),
  z
    .object({
      ...common,
      action: z.literal("invoice.create"),
      billingAccountId: id,
      tenancyId: id.optional(),
      type: z.enum([
        "RENT",
        "SECURITY_DEPOSIT",
        "LATE_FEE",
        "ADDITIONAL_CHARGE",
        "OTHER",
      ]),
      periodStart: day,
      periodEnd: day,
      issueDate: day,
      dueDate: day,
      description: reason,
      amount: amountInput,
      notes,
    })
    .strict(),
  z.object({ ...common, action: z.literal("invoice.issue"), id }).strict(),
  z
    .object({ ...common, action: z.literal("invoice.void"), id, reason })
    .strict(),
  z
    .object({
      ...common,
      action: z.literal("payment.record"),
      payerBillingAccountId: id,
      amount: amountInput,
      date: day,
      method,
      reference,
      notes,
      allocations,
      allowThirdParty: z.boolean().default(false),
    })
    .strict(),
  z
    .object({
      ...common,
      action: z.literal("payment.allocate"),
      id,
      allocations: allocations.refine((a) => a.length > 0),
      allowThirdParty: z.boolean().default(false),
    })
    .strict(),
  z
    .object({ ...common, action: z.literal("payment.reverse"), id, reason })
    .strict(),
  z
    .object({ ...common, action: z.literal("allocation.reverse"), id, reason })
    .strict(),
  z
    .object({
      ...common,
      action: z.literal("invoice.adjust"),
      id,
      amount: amountInput,
      category: z.enum([
        "DISCOUNT",
        "CREDIT",
        "WRITE_OFF",
        "CORRECTION",
        "WITHHOLDING",
      ]),
      reason,
      reference,
    })
    .strict(),
  z
    .object({
      ...common,
      action: z.literal("deposit.move"),
      allocationId: id,
      kind: z.enum(["REFUND", "DEDUCTION"]),
      amount: amountInput,
      recipientBillingAccountId: id.optional(),
      date: day,
      reason,
      reference,
    })
    .strict(),
  z
    .object({
      ...common,
      action: z.literal("expense.create"),
      amount: amountInput,
      date: day,
      categoryCode: z.string().max(40),
      payee: text,
      description: reason,
      method,
      reference,
      notes,
    })
    .strict(),
  z
    .object({ ...common, action: z.literal("expense.reverse"), id, reason })
    .strict(),
  z
    .object({
      ...common,
      action: z.literal("bill.create"),
      amount: amountInput,
      categoryCode: z.string().max(40),
      vendor: text,
      description: reason,
      reference,
      periodStart: day,
      periodEnd: day,
      issueDate: day,
      dueDate: day,
    })
    .strict(),
  z
    .object({
      ...common,
      action: z.literal("bill.pay"),
      id,
      date: day,
      method,
      reference,
    })
    .strict(),
  z.object({ ...common, action: z.literal("bill.void"), id, reason }).strict(),
  z
    .object({
      ...common,
      action: z.literal("staff.create"),
      name: text,
      roleLabel: z.string().trim().min(1).max(80),
    })
    .strict(),
  z
    .object({
      ...common,
      action: z.literal("salary.create"),
      staffId: id,
      month,
      dueDate: day,
      gross: amountInput,
      deductions: zeroAmount.default("0"),
      reason: reason.optional(),
    })
    .strict(),
  z
    .object({
      ...common,
      action: z.literal("salary.pay"),
      id,
      date: day,
      method,
      reference,
    })
    .strict(),
  z
    .object({ ...common, action: z.literal("salary.void"), id, reason })
    .strict(),
]);
export type FinanceInput = z.infer<typeof financeSchema>;
