import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/database/client";
import { requirePropertyAdmin } from "@/server/authorization/guards";
import { AccessError } from "@/server/security/errors";
import {
  financialPeriod,
  date,
  todayIn,
  shiftDays,
  type Period,
} from "@/domain/billing/domain";
import { percentage } from "@/shared/money";
import { scopedAccountWhere } from "@/server/services/finance/core";

export type SearchParams = Record<string, string | string[] | undefined>;
export const accountSelect = {
  id: true,
  tenantId: true,
  corporateAccountId: true,
  tenant: { select: { user: { select: { name: true } } } },
  corporateAccount: { select: { legalName: true } },
} satisfies Prisma.BillingAccountSelect;
export const accountName = (account: {
  tenant: { user: { name: string } } | null;
  corporateAccount: { legalName: string } | null;
}) =>
  account.corporateAccount?.legalName ??
  account.tenant?.user.name ??
  "Billing account";
const staySelect = {
  id: true,
  payerType: true,
  tenant: { select: { user: { select: { name: true } } } },
  bedAssignments: {
    orderBy: { startsOn: "desc" },
    take: 1,
    select: {
      bed: { select: { bedCode: true, room: { select: { name: true } } } },
    },
  },
} satisfies Prisma.TenancySelect;
const invoiceSelect = {
  id: true,
  invoiceNumber: true,
  type: true,
  periodStart: true,
  periodEnd: true,
  issueDate: true,
  dueDate: true,
  totalPaise: true,
  state: true,
  currency: true,
  billingAccount: { select: accountSelect },
  tenancy: { select: staySelect },
  balance: true,
} satisfies Prisma.InvoiceSelect;

export async function financePageContext(input: SearchParams = {}) {
  const scope = await requirePropertyAdmin();
  const settings = await getDb().propertyFinanceSettings.findUnique({
    where: { propertyId: scope.assignedPropertyId },
  });
  const today = todayIn(settings?.timeZone);
  let period: Period,
    periodError: string | null = null;
  try {
    period = financialPeriod(input, today);
  } catch {
    period = financialPeriod({}, today);
    periodError =
      "Choose valid dates spanning 1 to 366 days. Showing this month until the range is corrected.";
  }
  return { scope, settings, today, period, periodError };
}

export async function getFinancialSummary(input: SearchParams = {}) {
  const context = await financePageContext(input),
    db = getDb(),
    propertyId = context.scope.assignedPropertyId;
  const start = date(context.period.start),
    end = date(context.period.end);
  const rows = await db.$queryRaw<
    {
      billed: bigint;
      collected: bigint;
      credits: bigint;
      outstanding: bigint;
      overdue: bigint;
      rentCash: bigint;
      otherIncome: bigint;
      expenses: bigint;
      unallocated: bigint;
      depositsHeld: bigint;
      billsDue: bigint;
      billsOverdue: bigint;
    }[]
  >`
  SELECT
    COALESCE((SELECT SUM(i."totalPaise") FROM "Invoice" i WHERE i."propertyId" = ${propertyId} AND i.type = 'RENT' AND i.state = 'ISSUED' AND i."periodStart" >= ${start} AND i."periodStart" < ${end}),0)::bigint AS billed,
    COALESCE((SELECT SUM(b."paidPaise") FROM "InvoiceBalance" b JOIN "Invoice" i ON i.id = b."invoiceId" WHERE i."propertyId" = ${propertyId} AND i.type = 'RENT' AND i.state = 'ISSUED' AND i."periodStart" >= ${start} AND i."periodStart" < ${end}),0)::bigint AS collected,
    COALESCE((SELECT SUM(b."creditPaise") FROM "InvoiceBalance" b JOIN "Invoice" i ON i.id = b."invoiceId" WHERE i."propertyId" = ${propertyId} AND i.type = 'RENT' AND i.state = 'ISSUED' AND i."periodStart" >= ${start} AND i."periodStart" < ${end}),0)::bigint AS credits,
    COALESCE((SELECT SUM(b."outstandingPaise") FROM "InvoiceBalance" b JOIN "Invoice" i ON i.id = b."invoiceId" WHERE i."propertyId" = ${propertyId} AND i.type = 'RENT' AND i.state = 'ISSUED' AND i."periodStart" >= ${start} AND i."periodStart" < ${end}),0)::bigint AS outstanding,
    COALESCE((SELECT SUM(b."outstandingPaise") FROM "InvoiceBalance" b JOIN "Invoice" i ON i.id = b."invoiceId" WHERE i."propertyId" = ${propertyId} AND i.type = 'RENT' AND b.status = 'OVERDUE' AND i."periodStart" >= ${start} AND i."periodStart" < ${end}),0)::bigint AS overdue,
    COALESCE((SELECT SUM(a."amountPaise") FROM "PaymentAllocation" a JOIN "Payment" p ON p.id = a."paymentId" JOIN "Invoice" i ON i.id = a."invoiceId" WHERE p."propertyId" = ${propertyId} AND p.state = 'CONFIRMED' AND a."reversedAt" IS NULL AND i.type = 'RENT' AND p."paymentDate" >= ${start} AND p."paymentDate" < ${end}),0)::bigint AS "rentCash",
    (COALESCE((SELECT SUM(a."amountPaise") FROM "PaymentAllocation" a JOIN "Payment" p ON p.id = a."paymentId" JOIN "Invoice" i ON i.id = a."invoiceId" WHERE p."propertyId" = ${propertyId} AND p.state = 'CONFIRMED' AND a."reversedAt" IS NULL AND i.type NOT IN ('RENT','SECURITY_DEPOSIT') AND p."paymentDate" >= ${start} AND p."paymentDate" < ${end}),0) +
     COALESCE((SELECT SUM(d."amountPaise") FROM "DepositMovement" d JOIN "PaymentAllocation" a ON a.id = d."allocationId" JOIN "Payment" p ON p.id = a."paymentId" WHERE p."propertyId" = ${propertyId} AND d.kind = 'DEDUCTION' AND d.date >= ${start} AND d.date < ${end}),0))::bigint AS "otherIncome",
    COALESCE((SELECT SUM(e."amountPaise") FROM "Expense" e WHERE e."propertyId" = ${propertyId} AND e."reversedAt" IS NULL AND e.date >= ${start} AND e.date < ${end}),0)::bigint AS expenses,
    COALESCE((SELECT SUM(b."unallocatedPaise") FROM "PaymentBalance" b WHERE b."propertyId" = ${propertyId}),0)::bigint AS unallocated,
    COALESCE((SELECT SUM(a."amountPaise" - COALESCE((SELECT SUM(d."amountPaise") FROM "DepositMovement" d WHERE d."allocationId" = a.id),0)) FROM "PaymentAllocation" a JOIN "Invoice" i ON i.id = a."invoiceId" JOIN "Payment" p ON p.id = a."paymentId" WHERE i."propertyId" = ${propertyId} AND i.type = 'SECURITY_DEPOSIT' AND p.state = 'CONFIRMED' AND a."reversedAt" IS NULL),0)::bigint AS "depositsHeld",
    (SELECT COUNT(*) FROM "Bill" b WHERE b."propertyId" = ${propertyId} AND b."voidedAt" IS NULL AND b."dueDate" >= ${date(context.today)} AND b."dueDate" <= ${date(shiftDays(context.today, 7))} AND NOT EXISTS (SELECT 1 FROM "Expense" e WHERE e."billId" = b.id AND e."reversedAt" IS NULL))::bigint AS "billsDue",
    (SELECT COUNT(*) FROM "Bill" b WHERE b."propertyId" = ${propertyId} AND b."voidedAt" IS NULL AND b."dueDate" < ${date(context.today)} AND NOT EXISTS (SELECT 1 FROM "Expense" e WHERE e."billId" = b.id AND e."reversedAt" IS NULL))::bigint AS "billsOverdue"`;
  const totals = rows[0],
    operatingIncome = totals.rentCash + totals.otherIncome;
  return {
    ...context,
    ...totals,
    operatingIncome,
    netOperatingResult: operatingIncome - totals.expenses,
    collectionRate: percentage(totals.collected, totals.billed),
    expenseRatio: percentage(totals.expenses, operatingIncome),
  };
}

export async function getFinanceRegister(input: SearchParams = {}) {
  const context = await financePageContext(input),
    propertyId = context.scope.assignedPropertyId,
    db = getDb();
  const q = typeof input.q === "string" ? input.q.trim().slice(0, 120) : "";
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(10000)
    .catch(1)
    .parse(input.page);
  const status = z
    .enum([
      "all",
      "PAID",
      "PARTIALLY_PAID",
      "outstanding",
      "OVERDUE",
      "DRAFT",
      "VOID",
    ])
    .catch("all")
    .parse(input.status);
  const payer = z
    .enum(["all", "TENANT", "CORPORATE"])
    .catch("all")
    .parse(input.payer);
  const where: Prisma.InvoiceWhereInput = {
    propertyId,
    periodStart: {
      gte: date(context.period.start),
      lt: date(context.period.end),
    },
    ...(status === "outstanding"
      ? { state: "ISSUED", balance: { outstandingPaise: { gt: 0n } } }
      : status !== "all"
        ? { balance: { status } }
        : {}),
    ...(payer !== "all"
      ? {
          billingAccount:
            payer === "TENANT"
              ? { tenantId: { not: null } }
              : { corporateAccountId: { not: null } },
        }
      : {}),
    ...(q
      ? {
          OR: [
            { invoiceNumber: { contains: q, mode: "insensitive" } },
            {
              billingAccount: {
                corporateAccount: {
                  legalName: { contains: q, mode: "insensitive" },
                },
              },
            },
            {
              billingAccount: {
                tenant: {
                  user: { name: { contains: q, mode: "insensitive" } },
                },
              },
            },
            {
              tenancy: {
                tenant: {
                  user: { name: { contains: q, mode: "insensitive" } },
                },
              },
            },
            {
              tenancy: {
                bedAssignments: {
                  some: {
                    bed: {
                      room: { name: { contains: q, mode: "insensitive" } },
                    },
                  },
                },
              },
            },
          ],
        }
      : {}),
  };
  const paymentWhere: Prisma.PaymentWhereInput = {
    propertyId,
    paymentDate: {
      gte: date(context.period.start),
      lt: date(context.period.end),
    },
    ...(q
      ? {
          OR: [
            { receiptNumber: { contains: q, mode: "insensitive" } },
            { reference: { contains: q, mode: "insensitive" } },
            {
              payer: {
                corporateAccount: {
                  legalName: { contains: q, mode: "insensitive" },
                },
              },
            },
            {
              payer: {
                tenant: {
                  user: { name: { contains: q, mode: "insensitive" } },
                },
              },
            },
          ],
        }
      : {}),
  };
  const [invoices, count, payments, paymentCount] = await Promise.all([
    db.invoice.findMany({
      where,
      select: invoiceSelect,
      orderBy: [{ dueDate: "desc" }, { id: "asc" }],
      skip: (page - 1) * 30,
      take: 30,
    }),
    db.invoice.count({ where }),
    db.payment.findMany({
      where: paymentWhere,
      select: {
        id: true,
        receiptNumber: true,
        paymentDate: true,
        method: true,
        reference: true,
        state: true,
        amountPaise: true,
        balance: true,
        payer: { select: accountSelect },
      },
      orderBy: [{ paymentDate: "desc" }, { id: "asc" }],
      skip: (page - 1) * 30,
      take: 30,
    }),
    db.payment.count({ where: paymentWhere }),
  ]);
  return {
    ...context,
    q,
    page,
    status,
    payer,
    invoices,
    count,
    payments,
    paymentCount,
  };
}
export async function getInvoice(id: string) {
  const { assignedPropertyId } = await requirePropertyAdmin();
  const row = await getDb().invoice.findFirst({
    where: { id: z.uuid().parse(id), propertyId: assignedPropertyId },
    select: {
      ...invoiceSelect,
      notes: true,
      voidReason: true,
      finalizedAt: true,
      property: { select: { name: true, isDevelopmentFixture: true } },
      lines: {
        select: {
          id: true,
          description: true,
          quantity: true,
          unitAmountPaise: true,
          totalPaise: true,
        },
      },
      allocations: {
        select: {
          id: true,
          amountPaise: true,
          reversedAt: true,
          reversalReason: true,
          payment: {
            select: {
              id: true,
              receiptNumber: true,
              paymentDate: true,
              state: true,
              payer: { select: accountSelect },
            },
          },
        },
      },
      adjustments: {
        select: {
          id: true,
          amountPaise: true,
          reason: true,
          category: true,
          reference: true,
          createdAt: true,
        },
      },
    },
  });
  if (!row) throw new AccessError(404);
  return row;
}
export async function getReceipt(id: string) {
  const { assignedPropertyId } = await requirePropertyAdmin();
  const row = await getDb().payment.findFirst({
    where: { id: z.uuid().parse(id), propertyId: assignedPropertyId },
    select: {
      id: true,
      receiptNumber: true,
      amountPaise: true,
      method: true,
      reference: true,
      paymentDate: true,
      state: true,
      source: true,
      notes: true,
      reversalReason: true,
      balance: true,
      payerBillingAccountId: true,
      payer: { select: accountSelect },
      property: { select: { name: true, isDevelopmentFixture: true } },
      allocations: {
        select: {
          id: true,
          amountPaise: true,
          reversedAt: true,
          reversalReason: true,
          invoice: { select: invoiceSelect },
          depositMovements: {
            select: {
              id: true,
              kind: true,
              amountPaise: true,
              date: true,
              reason: true,
              recipient: { select: accountSelect },
            },
          },
        },
      },
    },
  });
  if (!row) throw new AccessError(404);
  return row;
}
export async function getFinanceOptions(query = "") {
  const context = await financePageContext(),
    propertyId = context.scope.assignedPropertyId,
    db = getDb();
  const q = query.trim().slice(0, 120);
  const [accounts, stays, categories, staff, invoices] = await Promise.all([
    db.billingAccount.findMany({
      where: scopedAccountWhere(propertyId),
      select: accountSelect,
      take: 500,
      orderBy: { id: "asc" },
    }),
    db.tenancy.findMany({
      where: { propertyId, actualCheckoutDate: null },
      select: {
        ...staySelect,
        actualCheckInDate: true,
        rentTerms: {
          orderBy: { effectiveFrom: "desc" },
          select: {
            id: true,
            monthlyRentPaise: true,
            effectiveFrom: true,
            effectiveUntil: true,
          },
        },
        responsibilities: {
          select: {
            billingAccountId: true,
            monthlyAmountPaise: true,
            validFrom: true,
            validUntil: true,
            billingAccount: { select: accountSelect },
          },
        },
      },
      take: 500,
      orderBy: { id: "asc" },
    }),
    db.expenseCategory.findMany({ orderBy: { name: "asc" } }),
    db.staffPayee.findMany({
      where: { propertyId, active: true },
      select: { id: true, name: true, roleLabel: true },
      take: 500,
      orderBy: { name: "asc" },
    }),
    db.invoice.findMany({
      where: {
        propertyId,
        state: "ISSUED",
        balance: { outstandingPaise: { gt: 0n } },
        ...(q
          ? {
              OR: [
                { invoiceNumber: { contains: q, mode: "insensitive" } },
                {
                  tenancy: {
                    tenant: {
                      user: { name: { contains: q, mode: "insensitive" } },
                    },
                  },
                },
              ],
            }
          : {}),
      },
      select: invoiceSelect,
      take: 100,
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    }),
  ]);
  return { ...context, accounts, stays, categories, staff, invoices };
}
export async function getExpenses(input: SearchParams = {}) {
  const context = await financePageContext(input),
    propertyId = context.scope.assignedPropertyId,
    db = getDb();
  const q = typeof input.q === "string" ? input.q.trim().slice(0, 120) : "",
    category =
      typeof input.category === "string" ? input.category.slice(0, 40) : "";
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(10000)
    .catch(1)
    .parse(input.page);
  const where: Prisma.ExpenseWhereInput = {
    propertyId,
    date: { gte: date(context.period.start), lt: date(context.period.end) },
    ...(category ? { categoryCode: category } : {}),
    ...(q
      ? {
          OR: [
            { payee: { contains: q, mode: "insensitive" } },
            { description: { contains: q, mode: "insensitive" } },
            { reference: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const [expenses, count, breakdown, categories] = await Promise.all([
    db.expense.findMany({
      where,
      select: {
        id: true,
        amountPaise: true,
        date: true,
        payee: true,
        description: true,
        method: true,
        reference: true,
        reversedAt: true,
        reversalReason: true,
        billId: true,
        salaryId: true,
        category: { select: { name: true } },
      },
      take: 30,
      skip: (page - 1) * 30,
      orderBy: [{ date: "desc" }, { id: "asc" }],
    }),
    db.expense.count({ where }),
    db.expense.groupBy({
      by: ["categoryCode"],
      where: { ...where, reversedAt: null },
      _sum: { amountPaise: true },
    }),
    db.expenseCategory.findMany({ orderBy: { name: "asc" } }),
  ]);
  return {
    ...context,
    expenses,
    count,
    breakdown,
    categories,
    q,
    category,
    page,
  };
}
export async function getPayables(input: SearchParams = {}) {
  const context = await financePageContext(input),
    propertyId = context.scope.assignedPropertyId,
    db = getDb();
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(10000)
    .catch(1)
    .parse(input.page);
  const where = {
    propertyId,
    dueDate: { gte: date(context.period.start), lt: date(context.period.end) },
  };
  const expenseSelect = {
    id: true,
    amountPaise: true,
    date: true,
    reversedAt: true,
    method: true,
    reference: true,
  } satisfies Prisma.ExpenseSelect;
  const billWhere: Prisma.BillWhereInput =
    input.attention === "overdue"
      ? {
          propertyId,
          voidedAt: null,
          dueDate: { lt: date(context.today) },
          expenses: { none: { reversedAt: null } },
        }
      : input.attention === "upcoming"
        ? {
            propertyId,
            voidedAt: null,
            dueDate: {
              gte: date(context.today),
              lte: date(shiftDays(context.today, 7)),
            },
            expenses: { none: { reversedAt: null } },
          }
        : where;
  const [bills, salaries, billCount, salaryCount] = await Promise.all([
    db.bill.findMany({
      where: billWhere,
      select: {
        id: true,
        vendor: true,
        description: true,
        reference: true,
        dueDate: true,
        amountPaise: true,
        voidedAt: true,
        voidReason: true,
        category: { select: { name: true } },
        expenses: { select: expenseSelect },
      },
      take: 30,
      skip: (page - 1) * 30,
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    }),
    db.salaryObligation.findMany({
      where,
      select: {
        id: true,
        dueDate: true,
        periodStart: true,
        grossPaise: true,
        deductionsPaise: true,
        netPaise: true,
        reason: true,
        voidedAt: true,
        voidReason: true,
        staff: { select: { name: true, roleLabel: true } },
        expenses: { select: expenseSelect },
      },
      take: 30,
      skip: (page - 1) * 30,
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    }),
    db.bill.count({ where: billWhere }),
    db.salaryObligation.count({ where }),
  ]);
  return { ...context, bills, salaries, billCount, salaryCount, page };
}

export async function getUnallocated(input: SearchParams = {}) {
  const scope = await requirePropertyAdmin();
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(10000)
    .catch(1)
    .parse(input.page);
  const where: Prisma.PaymentWhereInput = {
    propertyId: scope.assignedPropertyId,
    state: "CONFIRMED",
    balance: { unallocatedPaise: { gt: 0n } },
  };
  const [payments, count] = await Promise.all([
    getDb().payment.findMany({
      where,
      select: {
        id: true,
        receiptNumber: true,
        paymentDate: true,
        amountPaise: true,
        payer: { select: accountSelect },
        balance: true,
      },
      take: 30,
      skip: (page - 1) * 30,
      orderBy: [{ paymentDate: "asc" }, { id: "asc" }],
    }),
    getDb().payment.count({ where }),
  ]);
  return { payments, count, page };
}
