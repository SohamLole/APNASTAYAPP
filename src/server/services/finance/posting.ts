import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { FinanceInput } from "@/domain/billing/schemas";
import { monthPeriod } from "@/domain/billing/domain";
import { parseAmount, sumPaise } from "@/shared/money";
import { AccessError, OperationError } from "@/server/security/errors";
import { generateRent, reviseRent } from "./rent";
import {
  type Tx,
  type FinanceContext,
  financeAudit,
  actualDate,
  date,
  scopedAccount,
  scopedInvoice,
  scopedPayment,
  referenceNumber,
  createInvoice,
  issueInvoice,
} from "./core";

// Internal posting boundary: caller owns a property-locked, authorized transaction.
// Also reused by explicitly guarded fictional seeding; never called by a client directly.
export async function executeFinance(
  tx: Tx,
  c: FinanceContext,
  data: FinanceInput,
): Promise<Prisma.InputJsonObject> {
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(data))
    .digest("hex");
  const previous = await tx.financeCommand.findUnique({
    where: { propertyId_key: { propertyId: c.propertyId, key: data.key } },
  });
  if (previous) {
    if (previous.fingerprint !== fingerprint)
      throw new OperationError(
        "This request key was already used with different details. Refresh the form before starting another operation.",
      );
    return previous.result as Prisma.InputJsonObject;
  }
  const result = await post(tx, c, data);
  await tx.financeCommand.create({
    data: {
      propertyId: c.propertyId,
      actorId: c.actorId,
      key: data.key,
      action: data.action,
      fingerprint,
      result,
    },
  });
  return result;
}
async function allocate(
  tx: Tx,
  c: FinanceContext,
  paymentId: string,
  allocations: { invoiceId: string; amount: string }[],
  allowThirdParty: boolean,
) {
  const payment = await scopedPayment(tx, c, paymentId);
  if (payment.state !== "CONFIRMED")
    throw new OperationError(
      "Only a confirmed manual payment can be allocated.",
    );
  let available = payment.balance!.unallocatedPaise;
  for (const entry of allocations) {
    const invoice = await scopedInvoice(tx, c, entry.invoiceId),
      amount = parseAmount(entry.amount);
    if (
      !allowThirdParty &&
      invoice.billingAccountId !== payment.payerBillingAccountId
    )
      throw new OperationError(
        "This payer differs from the invoice account. Explicitly confirm third-party payment to continue.",
      );
    if (
      invoice.state !== "ISSUED" ||
      amount > available ||
      amount > invoice.balance!.outstandingPaise
    )
      throw new OperationError(
        "Allocation exceeds the available payment or invoice balance. Refresh and check the amounts.",
      );
    const row = await tx.paymentAllocation.create({
      data: {
        paymentId,
        invoiceId: invoice.id,
        amountPaise: amount,
        createdBy: c.actorId,
      },
    });
    await financeAudit(tx, c, "PAYMENT_ALLOCATED", "PaymentAllocation", row.id);
    if (invoice.type === "SECURITY_DEPOSIT")
      await financeAudit(
        tx,
        c,
        "DEPOSIT_RECEIVED",
        "PaymentAllocation",
        row.id,
      );
    available -= amount;
  }
}
async function category(tx: Tx, code: string) {
  if (!(await tx.expenseCategory.findUnique({ where: { code } })))
    throw new OperationError("Choose a configured expense category.");
}
async function post(
  tx: Tx,
  c: FinanceContext,
  data: FinanceInput,
): Promise<Prisma.InputJsonObject> {
  if (data.action === "rent.configure") {
    if (
      await tx.propertyFinanceSettings.findUnique({
        where: { propertyId: c.propertyId },
      })
    )
      throw new OperationError(
        "Rent policy is already configured. Policy revisions require business review.",
      );
    await tx.propertyFinanceSettings.create({
      data: {
        propertyId: c.propertyId,
        proration: data.proration,
        dueDay: data.dueDay,
      },
    });
    await financeAudit(tx, c, "FINANCE_CONFIGURED", "Property", c.propertyId);
    return { id: c.propertyId };
  }
  if (data.action === "rent.generate") return generateRent(tx, c, data.month);
  if (data.action === "rent.term") return reviseRent(tx, c, data);
  if (data.action === "invoice.create") {
    if (data.type === "RENT")
      throw new OperationError(
        "Use monthly generation for rent. Record corrections as additional charges or credits.",
      );
    const row = await createInvoice(
      tx,
      c,
      { ...data, amountPaise: parseAmount(data.amount) },
      false,
    );
    return { id: row.id };
  }
  if (data.action === "invoice.issue") {
    await issueInvoice(tx, c, data.id);
    return { id: data.id };
  }
  if (data.action === "invoice.void") {
    const invoice = await scopedInvoice(tx, c, data.id);
    if (
      invoice.state === "VOID" ||
      (await tx.paymentAllocation.count({
        where: { invoiceId: invoice.id },
      })) ||
      (await tx.invoiceAdjustment.count({ where: { invoiceId: invoice.id } }))
    )
      throw new OperationError(
        "Invoices with accounting history cannot be voided. Use a documented credit or replacement charge.",
      );
    await tx.invoice.update({
      where: { id: invoice.id },
      data: { state: "VOID", voidedAt: new Date(), voidReason: data.reason },
    });
    await financeAudit(tx, c, "INVOICE_VOIDED", "Invoice", invoice.id);
    return { id: invoice.id };
  }
  if (data.action === "payment.record") {
    await scopedAccount(tx, c, data.payerBillingAccountId);
    const row = await tx.payment.create({
      data: {
        propertyId: c.propertyId,
        payerBillingAccountId: data.payerBillingAccountId,
        amountPaise: parseAmount(data.amount),
        paymentDate: actualDate(c, data.date),
        method: data.method,
        reference: data.reference,
        notes: data.notes,
        receivedBy: c.actorId,
        receiptNumber: await referenceNumber(tx, c, "REC", data.date),
      },
    });
    await financeAudit(tx, c, "PAYMENT_RECORDED", "Payment", row.id);
    await financeAudit(tx, c, "PAYMENT_CONFIRMED", "Payment", row.id);
    await allocate(tx, c, row.id, data.allocations, data.allowThirdParty);
    return { id: row.id, receiptNumber: row.receiptNumber };
  }
  if (data.action === "payment.allocate") {
    await allocate(tx, c, data.id, data.allocations, data.allowThirdParty);
    return { id: data.id };
  }
  if (data.action === "payment.reverse") {
    const payment = await scopedPayment(tx, c, data.id);
    if (
      payment.state !== "CONFIRMED" ||
      (await tx.depositMovement.count({
        where: { allocation: { paymentId: payment.id } },
      }))
    )
      throw new OperationError(
        "This payment is already reversed or has deposit settlement history.",
      );
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        state: "REVERSED",
        reversedAt: new Date(),
        reversalReason: data.reason,
      },
    });
    await financeAudit(tx, c, "PAYMENT_REVERSED", "Payment", payment.id);
    return { id: payment.id };
  }
  if (data.action === "allocation.reverse") {
    const allocation = await tx.paymentAllocation.findFirst({
      where: { id: data.id, payment: { propertyId: c.propertyId } },
      include: { _count: { select: { depositMovements: true } } },
    });
    if (!allocation) throw new AccessError(404);
    if (allocation.reversedAt || allocation._count.depositMovements)
      throw new OperationError(
        "This allocation is reversed or has deposit settlement history.",
      );
    await tx.paymentAllocation.update({
      where: { id: allocation.id },
      data: { reversedAt: new Date(), reversalReason: data.reason },
    });
    await financeAudit(
      tx,
      c,
      "ALLOCATION_REVERSED",
      "PaymentAllocation",
      allocation.id,
    );
    return { id: allocation.id };
  }
  if (data.action === "invoice.adjust") {
    const invoice = await scopedInvoice(tx, c, data.id),
      amount = parseAmount(data.amount);
    if (
      invoice.state !== "ISSUED" ||
      amount > invoice.balance!.outstandingPaise
    )
      throw new OperationError(
        "Credit must fit the issued invoice's outstanding balance.",
      );
    if (
      data.category === "WITHHOLDING" &&
      !(await tx.propertyFinanceSettings.findFirst({
        where: { propertyId: c.propertyId, withholdingEnabled: true },
      }))
    )
      throw new OperationError(
        "Withholding recognition has not been configured for this property.",
      );
    const row = await tx.invoiceAdjustment.create({
      data: {
        invoiceId: invoice.id,
        amountPaise: amount,
        category: data.category,
        reason: data.reason,
        reference: data.reference,
        createdBy: c.actorId,
      },
    });
    await financeAudit(
      tx,
      c,
      "ADJUSTMENT_CREATED",
      "InvoiceAdjustment",
      row.id,
    );
    return { id: row.id };
  }
  if (data.action === "deposit.move") {
    const allocation = await tx.paymentAllocation.findFirst({
      where: { id: data.allocationId, payment: { propertyId: c.propertyId } },
      include: {
        payment: true,
        invoice: true,
        depositMovements: { select: { amountPaise: true } },
      },
    });
    if (!allocation) throw new AccessError(404);
    const amount = parseAmount(data.amount);
    if (
      allocation.invoice.type !== "SECURITY_DEPOSIT" ||
      allocation.payment.state !== "CONFIRMED" ||
      allocation.reversedAt ||
      amount >
        allocation.amountPaise -
          sumPaise(allocation.depositMovements.map((d) => d.amountPaise))
    )
      throw new OperationError("This deposit does not have enough held funds.");
    if (
      data.kind === "REFUND" &&
      data.recipientBillingAccountId !==
        allocation.payment.payerBillingAccountId
    )
      throw new OperationError(
        "Refund recipient must be the original deposit payer. Recipient changes require a later approved settlement workflow.",
      );
    const row = await tx.depositMovement.create({
      data: {
        allocationId: allocation.id,
        kind: data.kind,
        amountPaise: amount,
        recipientBillingAccountId:
          data.kind === "REFUND" ? data.recipientBillingAccountId : null,
        date: actualDate(c, data.date),
        reason: data.reason,
        reference: data.reference,
        createdBy: c.actorId,
      },
    });
    await financeAudit(
      tx,
      c,
      data.kind === "REFUND" ? "DEPOSIT_REFUNDED" : "DEPOSIT_ADJUSTED",
      "DepositMovement",
      row.id,
    );
    return { id: row.id };
  }
  if (data.action === "expense.create") {
    await category(tx, data.categoryCode);
    if (data.categoryCode === "SALARY")
      throw new OperationError(
        "Create and pay a named salary obligation to record a salary outflow.",
      );
    const row = await tx.expense.create({
      data: {
        propertyId: c.propertyId,
        amountPaise: parseAmount(data.amount),
        date: actualDate(c, data.date),
        categoryCode: data.categoryCode,
        payee: data.payee,
        description: data.description,
        method: data.method,
        reference: data.reference,
        notes: data.notes,
        createdBy: c.actorId,
      },
    });
    await financeAudit(tx, c, "EXPENSE_CREATED", "Expense", row.id);
    return { id: row.id };
  }
  if (data.action === "expense.reverse") {
    const row = await tx.expense.findFirst({
      where: { id: data.id, propertyId: c.propertyId },
    });
    if (!row) throw new AccessError(404);
    if (row.reversedAt)
      throw new OperationError("This outflow is already reversed.");
    await tx.expense.update({
      where: { id: row.id },
      data: { reversedAt: new Date(), reversalReason: data.reason },
    });
    await financeAudit(tx, c, "EXPENSE_CORRECTED", "Expense", row.id);
    return { id: row.id };
  }
  if (data.action === "bill.create") {
    await category(tx, data.categoryCode);
    if (data.categoryCode === "SALARY")
      throw new OperationError("Use a named salary obligation for payroll.");
    if (data.periodStart >= data.periodEnd || data.issueDate > data.dueDate)
      throw new OperationError("Check bill period and due date.");
    const row = await tx.bill.create({
      data: {
        propertyId: c.propertyId,
        categoryCode: data.categoryCode,
        vendor: data.vendor,
        description: data.description,
        reference: data.reference,
        periodStart: date(data.periodStart),
        periodEnd: date(data.periodEnd),
        issueDate: date(data.issueDate),
        dueDate: date(data.dueDate),
        amountPaise: parseAmount(data.amount),
        createdBy: c.actorId,
      },
    });
    await financeAudit(tx, c, "BILL_CREATED", "Bill", row.id);
    return { id: row.id };
  }
  if (data.action === "staff.create") {
    const row = await tx.staffPayee.create({
      data: {
        propertyId: c.propertyId,
        name: data.name,
        roleLabel: data.roleLabel,
      },
    });
    await financeAudit(tx, c, "STAFF_PAYEE_CREATED", "StaffPayee", row.id);
    return { id: row.id };
  }
  if (data.action === "salary.create") {
    if (
      !(await tx.staffPayee.findFirst({
        where: { id: data.staffId, propertyId: c.propertyId, active: true },
        select: { id: true },
      }))
    )
      throw new AccessError(404);
    const gross = parseAmount(data.gross),
      deductions = parseAmount(data.deductions, true),
      period = monthPeriod(data.month);
    if (deductions >= gross || (deductions > 0n && !data.reason))
      throw new OperationError(
        "Deductions need a reason and must be less than gross payable.",
      );
    const row = await tx.salaryObligation.create({
      data: {
        propertyId: c.propertyId,
        staffId: data.staffId,
        periodStart: date(period.start),
        periodEnd: date(period.end),
        dueDate: date(data.dueDate),
        grossPaise: gross,
        deductionsPaise: deductions,
        netPaise: gross - deductions,
        reason: data.reason,
        createdBy: c.actorId,
      },
    });
    await financeAudit(tx, c, "SALARY_CREATED", "SalaryObligation", row.id);
    return { id: row.id };
  }
  if (data.action === "bill.pay" || data.action === "bill.void") {
    const row = await tx.bill.findFirst({
      where: { id: data.id, propertyId: c.propertyId },
      include: {
        expenses: { where: { reversedAt: null }, select: { id: true } },
      },
    });
    if (!row) throw new AccessError(404);
    if (row.voidedAt || row.expenses.length)
      throw new OperationError(
        "This bill is already paid or voided. Reverse an incorrect outflow before correcting it.",
      );
    if (data.action === "bill.void")
      await tx.bill.update({
        where: { id: row.id },
        data: { voidedAt: new Date(), voidReason: data.reason },
      });
    else {
      const expense = await tx.expense.create({
        data: {
          propertyId: c.propertyId,
          billId: row.id,
          categoryCode: row.categoryCode,
          amountPaise: row.amountPaise,
          date: actualDate(c, data.date),
          payee: row.vendor,
          description: row.description,
          method: data.method,
          reference: data.reference,
          createdBy: c.actorId,
        },
      });
      await financeAudit(tx, c, "EXPENSE_CREATED", "Expense", expense.id);
    }
    await financeAudit(
      tx,
      c,
      data.action === "bill.pay" ? "BILL_PAID" : "BILL_VOIDED",
      "Bill",
      row.id,
    );
    return { id: row.id };
  }
  if (data.action === "salary.pay" || data.action === "salary.void") {
    const row = await tx.salaryObligation.findFirst({
      where: { id: data.id, propertyId: c.propertyId },
      include: {
        staff: { select: { name: true } },
        expenses: { where: { reversedAt: null }, select: { id: true } },
      },
    });
    if (!row) throw new AccessError(404);
    if (row.voidedAt || row.expenses.length)
      throw new OperationError("This salary is already paid or voided.");
    if (data.action === "salary.void")
      await tx.salaryObligation.update({
        where: { id: row.id },
        data: { voidedAt: new Date(), voidReason: data.reason },
      });
    else {
      const expense = await tx.expense.create({
        data: {
          propertyId: c.propertyId,
          salaryId: row.id,
          categoryCode: "SALARY",
          amountPaise: row.netPaise,
          date: actualDate(c, data.date),
          payee: row.staff.name,
          description: `Salary ${row.periodStart.toISOString().slice(0, 7)}`,
          method: data.method,
          reference: data.reference,
          createdBy: c.actorId,
        },
      });
      await financeAudit(tx, c, "EXPENSE_CREATED", "Expense", expense.id);
    }
    await financeAudit(
      tx,
      c,
      data.action === "salary.pay" ? "SALARY_PAID" : "SALARY_VOIDED",
      "SalaryObligation",
      row.id,
    );
    return { id: row.id };
  }
  throw new OperationError("Unknown finance operation.");
}
