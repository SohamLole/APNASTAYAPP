import "dotenv/config";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { publicFixtureDb } from "../helpers/public-listings";
import { getDb } from "@/database/client";
import { seedDevelopmentFixtures } from "@/server/services/development/fixtures";
import { runFinanceOperation as operation } from "@/server/services/finance/operations";
import { createInvoice, financeContext } from "@/server/services/finance/core";
import {
  getFinancialSummary,
  getInvoice,
  getReceipt,
  getExpenses,
  getPayables,
  getFinanceOptions,
  getFinanceRegister,
} from "@/server/repositories/finance";
import { POST as login } from "@/app/api/auth/[...all]/route";
import { POST as financePost } from "@/app/api/admin/finance/route";
import { date, monthPeriod, shiftDays, todayIn } from "@/domain/billing/domain";
import { snapshotCheckinRent } from "@/server/services/finance/rent";
const context = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => context.headers }));
let db: ReturnType<typeof publicFixtureDb>,
  propertyId: string,
  actorId: string,
  accountId: string,
  tenancyId: string,
  companyId: string,
  foreign: {
    propertyId: string;
    accountId: string;
    tenancyId: string;
    invoiceId: string;
    paymentId: string;
    expenseId: string;
    billId: string;
    salaryId: string;
    staffId: string;
    allocationId: string;
  };
let client = 50;
const today = todayIn(),
  period = monthPeriod(today.slice(0, 7));
const op = (data: Record<string, unknown>) =>
  operation({ key: randomUUID(), ...data });
async function authenticate(alias = "2") {
  const response = await login(
    new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "content-type": "application/json",
        "x-real-ip": `198.51.100.${client}`,
        "x-forwarded-for": `198.51.100.${client++}`,
      },
      body: JSON.stringify({ email: alias, password: alias }),
    }),
    { params: Promise.resolve({ all: ["sign-in", "email"] }) },
  );
  expect(response.status).toBe(200);
  context.headers = new Headers({
    cookie: response.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  });
}
async function charge(
  amount = "100",
  type = "OTHER",
  account = accountId,
  stay = tenancyId,
) {
  const row = await op({
    action: "invoice.create",
    billingAccountId: account,
    tenancyId: stay,
    type,
    amount,
    description: "FICTIONAL test charge",
    periodStart: period.start,
    periodEnd: period.end,
    issueDate: today,
    dueDate: shiftDays(today, 5),
  });
  await op({ action: "invoice.issue", id: row.id });
  return String(row.id);
}
async function payment(
  amount = "100",
  allocations: { invoiceId: string; amount: string }[] = [],
  payer = accountId,
  thirdParty = false,
) {
  return op({
    action: "payment.record",
    payerBillingAccountId: payer,
    amount,
    date: today,
    method: "BANK_TRANSFER",
    reference: "FICTIONAL PAYMENT",
    allocations,
    allowThirdParty: thirdParty,
  });
}
beforeAll(async () => {
  db = publicFixtureDb();
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.APP_URL = "http://localhost:3000";
  process.env.EMAIL_PROVIDER = "development";
  process.env.APNASTAY_DEV_LOGIN_ENABLED = "true";
  process.env.TRUSTED_PROXY_IP_HEADER = "x-real-ip";
  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    { env: process.env, stdio: "pipe" },
  );
  await db.$executeRawUnsafe(
    'TRUNCATE "User", "Property", "PartnerOrganization", "CorporateAccount", "AuditEvent", "RateLimitBucket" CASCADE',
  );
  await seedDevelopmentFixtures(db);
  const assignment = await db.propertyAdminAssignment.findFirstOrThrow({
    where: { user: { email: "dev-2@example.invalid" } },
  });
  propertyId = assignment.propertyId;
  actorId = assignment.userId;
  const account = await db.billingAccount.findFirstOrThrow({
    where: { tenant: { user: { email: "dev-3@example.invalid" } } },
  });
  accountId = account.id;
  tenancyId = (
    await db.tenancy.findFirstOrThrow({
      where: { tenantId: account.tenantId!, propertyId },
    })
  ).id;
  companyId = (
    await db.billingAccount.findFirstOrThrow({
      where: { corporateAccountId: { not: null } },
    })
  ).id;
  await authenticate();
});
afterAll(async () => {
  if (db) {
    await db.$executeRawUnsafe(
      'TRUNCATE "User", "Property", "PartnerOrganization", "CorporateAccount", "AuditEvent", "RateLimitBucket" CASCADE',
    );
    await db.$disconnect();
  }
  await getDb().$disconnect();
});
it("computes real fixture analytics without deposits, unallocated credits or unpaid bills inflating income", async () => {
  const s = await getFinancialSummary();
  expect(s).toMatchObject({
    billed: 3500000n,
    collected: 1760000n,
    outstanding: 1740000n,
    rentCash: 1760000n,
    otherIncome: 25000n,
    expenses: 150050n,
    netOperatingResult: 1634950n,
    unallocated: 60000n,
    depositsHeld: 1000000n,
    collectionRate: "50.28%",
    expenseRatio: "8.40%",
  });
  const before = await db.payment.count();
  await seedDevelopmentFixtures(db);
  expect(await db.payment.count()).toBe(before);
});
it("generates monthly rent idempotently under concurrent retries", async () => {
  const before = await db.invoice.count({ where: { type: "RENT" } });
  const results = await Promise.all([
    op({ action: "rent.generate", month: today.slice(0, 7) }),
    op({ action: "rent.generate", month: today.slice(0, 7) }),
  ]);
  expect(results.every((r) => r.created === 0 && r.unchanged === 4)).toBe(true);
  expect(await db.invoice.count({ where: { type: "RENT" } })).toBe(before);
});
it("skips a same-day checkout without blocking the other monthly obligations", async () => {
  const user = await db.user.create({
    data: {
      name: "FICTIONAL Same-day Resident",
      email: `${randomUUID()}@example.invalid`,
      tenantProfile: {
        create: {
          tenancies: {
            create: {
              propertyId,
              lifecycle: "CHECKED_OUT",
              payerType: "TENANT",
              actualCheckInDate: date(shiftDays(period.start, 1)),
              actualCheckoutDate: date(shiftDays(period.start, 1)),
            },
          },
        },
      },
    },
    include: { tenantProfile: { include: { tenancies: true } } },
  });
  const stay = user.tenantProfile!.tenancies[0];
  const bed = await db.bed.findFirstOrThrow({
    where: { room: { floor: { building: { propertyId } } } },
  });
  await db.$transaction((tx) =>
    snapshotCheckinRent(tx, stay.id, bed.id, stay.actualCheckInDate!, actorId),
  );
  expect(
    await db.tenancyRentTerm.count({ where: { tenancyId: stay.id } }),
  ).toBe(1);
  const result = await op({
    action: "rent.generate",
    month: today.slice(0, 7),
  });
  expect(result).toMatchObject({ created: 0, unchanged: 4 });
  expect(result.skipped).toContainEqual({
    tenancyId: stay.id,
    reason: "No billable days under the checkout-exclusive rent rule.",
  });
  expect(await db.invoice.count({ where: { tenancyId: stay.id } })).toBe(0);
});
it("preserves tenancy rent after inventory pricing changes", async () => {
  const assignment = await db.bedAssignment.findFirstOrThrow({
    where: { tenancyId },
    include: { bed: true },
  });
  await db.room.update({
    where: { id: assignment.bed.roomId },
    data: { monthlyRentPaise: 9900000n },
  });
  const next = monthPeriod(today.slice(0, 7)).end.slice(0, 7);
  await op({ action: "rent.generate", month: next });
  const invoices = await db.invoice.findMany({
    where: { tenancyId, type: "RENT", periodStart: date(`${next}-01`) },
  });
  expect(invoices.reduce((sum, i) => sum + i.totalPaise, 0n)).toBe(800000n);
});
it("captures check-in agreement, validates exact responsibility and future revisions", async () => {
  const user = await db.user.create({
    data: {
      name: "FICTIONAL Agreement Resident",
      email: `${randomUUID()}@example.invalid`,
      tenantProfile: {
        create: {
          tenancies: {
            create: {
              propertyId,
              payerType: "TENANT",
              actualCheckInDate: date(today),
            },
          },
        },
      },
    },
    include: { tenantProfile: { include: { tenancies: true } } },
  });
  const stay = user.tenantProfile!.tenancies[0];
  const bed = await db.bed.findFirstOrThrow({
    where: {
      room: {
        floor: { building: { propertyId } },
        roomType: { monthlyRentPaise: { not: null } },
      },
    },
  });
  await db.$transaction((tx) =>
    snapshotCheckinRent(tx, stay.id, bed.id, date(today), actorId),
  );
  const term = await db.tenancyRentTerm.findFirstOrThrow({
    where: { tenancyId: stay.id },
  });
  const account = await db.billingAccount.findUniqueOrThrow({
    where: { tenantId: user.tenantProfile!.id },
  });
  const next = monthPeriod(today.slice(0, 7)).end;
  await expect(
    op({
      action: "rent.term",
      tenancyId: stay.id,
      amount: "12000",
      effectiveFrom: next,
      responsibilities: [{ billingAccountId: account.id, amount: "11000" }],
      reason: "FICTIONAL increase",
    }),
  ).rejects.toThrow(/add up/);
  await op({
    action: "rent.term",
    tenancyId: stay.id,
    amount: "12000",
    effectiveFrom: next,
    responsibilities: [{ billingAccountId: account.id, amount: "12000" }],
    reason: "FICTIONAL agreed increase",
  });
  expect(
    (await db.tenancyRentTerm.findUniqueOrThrow({ where: { id: term.id } }))
      .effectiveUntil,
  ).toEqual(date(next));
  await op({ action: "rent.generate", month: next.slice(0, 7) });
  expect(
    (
      await db.invoice.findFirstOrThrow({
        where: { tenancyId: stay.id, type: "RENT", periodStart: date(next) },
      })
    ).totalPaise,
  ).toBe(1200000n);
  await expect(
    db.tenancyRentTerm.update({
      where: { id: term.id },
      data: { monthlyRentPaise: 1n },
    }),
  ).rejects.toThrow();
});
it("handles partial payments, multiple payments, overpayment credit and receipt references", async () => {
  const id = await charge("15000");
  const a = await payment("10000", [{ invoiceId: id, amount: "10000" }]);
  expect((await getInvoice(id)).balance).toMatchObject({
    paidPaise: 1000000n,
    outstandingPaise: 500000n,
    status: "PARTIALLY_PAID",
  });
  const b = await payment("7000", [{ invoiceId: id, amount: "5000" }]);
  expect((await getInvoice(id)).balance!.status).toBe("PAID");
  expect((await getReceipt(String(b.id))).balance!.unallocatedPaise).toBe(
    200000n,
  );
  expect(String(a.receiptNumber)).toMatch(/^APS-.*-REC-20\d{2}-\d{6}$/);
});
it("supports a corporate bank payment across multiple occupants without merging them", async () => {
  const a = await charge("4680", "OTHER", companyId),
    b = await charge(
      "1200",
      "OTHER",
      companyId,
      (
        await db.tenancy.findFirstOrThrow({
          where: { propertyId, lifecycle: "CHECKED_OUT" },
        })
      ).id,
    );
  const p = await payment(
    "5880",
    [
      { invoiceId: a, amount: "4680" },
      { invoiceId: b, amount: "1200" },
    ],
    companyId,
  );
  expect((await getReceipt(String(p.id))).allocations).toHaveLength(2);
  expect((await getInvoice(a)).balance!.status).toBe("PAID");
});
it("retains history when reversing payments and individual allocations", async () => {
  const id = await charge("100"),
    p = await payment("100", [{ invoiceId: id, amount: "100" }]);
  const a = (await getReceipt(String(p.id))).allocations[0];
  await op({
    action: "allocation.reverse",
    id: a.id,
    reason: "FICTIONAL allocation correction",
  });
  expect((await getInvoice(id)).balance!.outstandingPaise).toBe(10000n);
  await op({
    action: "payment.allocate",
    id: p.id,
    allocations: [{ invoiceId: id, amount: "50" }],
  });
  await op({
    action: "payment.reverse",
    id: p.id,
    reason: "FICTIONAL bank reversal",
  });
  expect((await getInvoice(id)).balance!.outstandingPaise).toBe(10000n);
  expect((await getReceipt(String(p.id))).allocations).toHaveLength(2);
  await expect(
    db.payment.delete({ where: { id: String(p.id) } }),
  ).rejects.toThrow();
});
it("prevents retries creating duplicate payments and detects changed request bodies", async () => {
  const payload = {
    key: randomUUID(),
    action: "payment.record",
    payerBillingAccountId: accountId,
    amount: "10.01",
    date: today,
    method: "CASH",
    allocations: [],
  };
  const [a, b] = await Promise.all([operation(payload), operation(payload)]);
  expect(a.id).toBe(b.id);
  await expect(operation({ ...payload, amount: "10.02" })).rejects.toThrow(
    /request key/,
  );
});
it("rejects excessive invoice/payment allocation atomically", async () => {
  const id = await charge("100");
  const before = await db.payment.count();
  await expect(
    payment("200", [{ invoiceId: id, amount: "100.01" }]),
  ).rejects.toThrow(/exceeds/);
  expect(await db.payment.count()).toBe(before);
  await expect(
    payment("50", [{ invoiceId: id, amount: "100" }]),
  ).rejects.toThrow(/exceeds/);
});
it("serializes competing invoice settlement and direct database allocations", async () => {
  const id = await charge("100"),
    a = await payment("100"),
    b = await payment("100");
  const results = await Promise.allSettled([
    op({
      action: "payment.allocate",
      id: a.id,
      allocations: [{ invoiceId: id, amount: "100" }],
    }),
    op({
      action: "payment.allocate",
      id: b.id,
      allocations: [{ invoiceId: id, amount: "100" }],
    }),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect((await getInvoice(id)).balance!.paidPaise).toBe(10000n);
  const other = await charge("100"),
    p = await payment("100");
  const raw = () =>
    db.$transaction((tx) =>
      tx.paymentAllocation.create({
        data: {
          invoiceId: other,
          paymentId: String(p.id),
          amountPaise: 7500n,
          createdBy: actorId,
        },
      }),
    );
  const rawResults = await Promise.allSettled([raw(), raw()]);
  expect(rawResults.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect((await getInvoice(other)).balance!.paidPaise).toBe(7500n);
});
it("uses credits for corrections and recognizes only explicitly enabled withholding", async () => {
  const id = await charge("100000");
  await payment("90000", [{ invoiceId: id, amount: "90000" }]);
  await expect(
    op({
      action: "invoice.adjust",
      id,
      amount: "10000",
      category: "WITHHOLDING",
      reason: "FICTIONAL authorized withholding",
    }),
  ).rejects.toThrow(/not been configured/);
  await db.propertyFinanceSettings.update({
    where: { propertyId },
    data: { withholdingEnabled: true },
  });
  await op({
    action: "invoice.adjust",
    id,
    amount: "10000",
    category: "WITHHOLDING",
    reason: "FICTIONAL authorized withholding",
    reference: "DEV-WITHHOLDING",
  });
  expect((await getInvoice(id)).balance).toMatchObject({
    status: "PAID",
    creditPaise: 1000000n,
  });
  await expect(
    db.invoice.update({ where: { id }, data: { totalPaise: 9000000n } }),
  ).rejects.toThrow();
  await expect(
    op({ action: "invoice.void", id, reason: "Wrong invoice" }),
  ).rejects.toThrow();
  const clean = await charge();
  await op({
    action: "invoice.void",
    id: clean,
    reason: "FICTIONAL duplicate charge",
  });
  expect((await getInvoice(clean)).balance!.status).toBe("VOID");
  await expect(
    payment("1", [{ invoiceId: clean, amount: "1" }]),
  ).rejects.toThrow();
});
it("keeps the corporate deposit payer and refund recipient separate from the occupant", async () => {
  const id = await charge("1000", "SECURITY_DEPOSIT"),
    p = await payment(
      "1000",
      [{ invoiceId: id, amount: "1000" }],
      companyId,
      true,
    );
  const receipt = await getReceipt(String(p.id)),
    allocationId = receipt.allocations[0].id;
  await expect(
    op({
      action: "deposit.move",
      allocationId,
      kind: "REFUND",
      amount: "100",
      recipientBillingAccountId: accountId,
      date: today,
      reason: "FICTIONAL deposit refund",
    }),
  ).rejects.toThrow(/original deposit payer/);
  await op({
    action: "deposit.move",
    allocationId,
    kind: "REFUND",
    amount: "700",
    recipientBillingAccountId: companyId,
    date: today,
    reason: "FICTIONAL deposit refund",
  });
  await op({
    action: "deposit.move",
    allocationId,
    kind: "DEDUCTION",
    amount: "300",
    date: today,
    reason: "FICTIONAL documented damage",
  });
  await expect(
    op({
      action: "deposit.move",
      allocationId,
      kind: "DEDUCTION",
      amount: "0.01",
      date: today,
      reason: "FICTIONAL excess",
    }),
  ).rejects.toThrow(/held funds/);
  await expect(
    op({ action: "payment.reverse", id: p.id, reason: "FICTIONAL reversal" }),
  ).rejects.toThrow(/settlement history/);
  expect(
    (await getReceipt(String(p.id))).allocations[0].depositMovements,
  ).toHaveLength(2);
});
it("creates exact expenses and audited reversals", async () => {
  const e = await op({
    action: "expense.create",
    amount: "0.01",
    date: today,
    categoryCode: "SUPPLIES",
    payee: "FICTIONAL supplier",
    description: "Exact penny expense",
    method: "CASH",
  });
  expect(
    (await db.expense.findUniqueOrThrow({ where: { id: String(e.id) } }))
      .amountPaise,
  ).toBe(1n);
  await op({
    action: "expense.reverse",
    id: e.id,
    reason: "FICTIONAL wrong expense",
  });
  expect(
    await db.auditEvent.count({ where: { subjectId: String(e.id) } }),
  ).toBe(2);
  await expect(
    db.expense.delete({ where: { id: String(e.id) } }),
  ).rejects.toThrow();
});
it("links bills to one outflow and handles reversal, repay and void", async () => {
  const b = await op({
    action: "bill.create",
    amount: "2400.01",
    categoryCode: "ELECTRICITY",
    vendor: "FICTIONAL electric",
    description: "Utility bill",
    periodStart: period.start,
    periodEnd: period.end,
    issueDate: period.start,
    dueDate: today,
  });
  const pay = { action: "bill.pay", id: b.id, date: today, method: "CASH" };
  const r = await Promise.allSettled([op(pay), op(pay)]);
  expect(r.filter((v) => v.status === "fulfilled")).toHaveLength(1);
  const outflow = await db.expense.findFirstOrThrow({
    where: { billId: String(b.id), reversedAt: null },
  });
  expect(outflow.amountPaise).toBe(240001n);
  await expect(
    op({ action: "bill.void", id: b.id, reason: "FICTIONAL mistake" }),
  ).rejects.toThrow();
  await op({
    action: "expense.reverse",
    id: outflow.id,
    reason: "FICTIONAL payment error",
  });
  await op(pay);
  expect(await db.expense.count({ where: { billId: String(b.id) } })).toBe(2);
});
it("tracks named salaries, deductions and unique periods with a single linked expense", async () => {
  const staff = await op({
    action: "staff.create",
    name: "FICTIONAL staff",
    roleLabel: "Caretaker",
  });
  const payload = {
    action: "salary.create",
    staffId: staff.id,
    month: today.slice(0, 7),
    dueDate: today,
    gross: "20000",
    deductions: "500.50",
    reason: "FICTIONAL approved deduction",
  };
  const salary = await op(payload);
  await expect(op(payload)).rejects.toThrow();
  await op({
    action: "salary.pay",
    id: salary.id,
    date: today,
    method: "BANK_TRANSFER",
    reference: "DEV-SALARY",
  });
  expect(
    (
      await db.expense.findFirstOrThrow({
        where: { salaryId: String(salary.id) },
      })
    ).amountPaise,
  ).toBe(1949950n);
  await expect(
    op({ action: "salary.pay", id: salary.id, date: today, method: "CASH" }),
  ).rejects.toThrow();
});
it("creates foreign fixtures for explicit resource ID tampering", async () => {
  const p = await db.property.create({
    data: { name: "FICTIONAL FOREIGN FINANCE", code: randomUUID() },
  });
  const user = await db.user.create({
    data: {
      name: "FOREIGN PRIVATE RESIDENT",
      email: `${randomUUID()}@example.invalid`,
      tenantProfile: {
        create: {
          billingAccount: { create: {} },
          tenancies: { create: { propertyId: p.id } },
        },
      },
    },
    include: {
      tenantProfile: { include: { billingAccount: true, tenancies: true } },
    },
  });
  foreign = {
    propertyId: p.id,
    accountId: user.tenantProfile!.billingAccount!.id,
    tenancyId: user.tenantProfile!.tenancies[0].id,
    invoiceId: "",
    paymentId: "",
    expenseId: "",
    billId: "",
    salaryId: "",
    staffId: "",
    allocationId: "",
  };
  const i = await db.$transaction(async (tx) =>
    createInvoice(tx, await financeContext(tx, p.id, actorId), {
      billingAccountId: foreign.accountId,
      tenancyId: foreign.tenancyId,
      type: "OTHER",
      periodStart: period.start,
      periodEnd: period.end,
      issueDate: today,
      dueDate: today,
      description: "FOREIGN CHARGE",
      amountPaise: 10000n,
    }),
  );
  foreign.invoiceId = i.id;
  const payment = await db.payment.create({
    data: {
      propertyId: p.id,
      payerBillingAccountId: foreign.accountId,
      receiptNumber: `FOREIGN-${randomUUID()}`,
      amountPaise: 10000n,
      method: "CASH",
      paymentDate: date(today),
      receivedBy: actorId,
    },
  });
  foreign.paymentId = payment.id;
  const a = await db.paymentAllocation.create({
    data: {
      paymentId: payment.id,
      invoiceId: i.id,
      amountPaise: 100n,
      createdBy: actorId,
    },
  });
  foreign.allocationId = a.id;
  const expense = await db.expense.create({
    data: {
      propertyId: p.id,
      categoryCode: "OTHER",
      amountPaise: 100n,
      date: date(today),
      payee: "FOREIGN",
      description: "FOREIGN",
      method: "CASH",
      createdBy: actorId,
    },
  });
  foreign.expenseId = expense.id;
  const bill = await db.bill.create({
    data: {
      propertyId: p.id,
      categoryCode: "OTHER",
      amountPaise: 100n,
      vendor: "FOREIGN",
      description: "FOREIGN",
      periodStart: date(period.start),
      periodEnd: date(period.end),
      issueDate: date(today),
      dueDate: date(today),
      createdBy: actorId,
    },
  });
  foreign.billId = bill.id;
  const staff = await db.staffPayee.create({
    data: { propertyId: p.id, name: "FOREIGN STAFF", roleLabel: "Private" },
  });
  foreign.staffId = staff.id;
  const salary = await db.salaryObligation.create({
    data: {
      propertyId: p.id,
      staffId: staff.id,
      periodStart: date(period.start),
      periodEnd: date(period.end),
      dueDate: date(today),
      grossPaise: 100n,
      netPaise: 100n,
      createdBy: actorId,
    },
  });
  foreign.salaryId = salary.id;
});
it("rejects foreign invoice, payment, allocation, expense, bill, salary, account and stay IDs", async () => {
  await expect(getInvoice(foreign.invoiceId)).rejects.toMatchObject({
    status: 404,
  });
  await expect(getReceipt(foreign.paymentId)).rejects.toMatchObject({
    status: 404,
  });
  for (const data of [
    { action: "invoice.issue", id: foreign.invoiceId },
    { action: "payment.reverse", id: foreign.paymentId, reason: "IDOR test" },
    {
      action: "allocation.reverse",
      id: foreign.allocationId,
      reason: "IDOR test",
    },
    { action: "expense.reverse", id: foreign.expenseId, reason: "IDOR test" },
    { action: "bill.pay", id: foreign.billId, date: today, method: "CASH" },
    { action: "salary.pay", id: foreign.salaryId, date: today, method: "CASH" },
    {
      action: "salary.create",
      staffId: foreign.staffId,
      month: today.slice(0, 7),
      dueDate: today,
      gross: "100",
    },
    {
      action: "rent.term",
      tenancyId: foreign.tenancyId,
      effectiveFrom: today,
      amount: "100",
      responsibilities: [{ billingAccountId: accountId, amount: "100" }],
      reason: "IDOR test",
    },
  ])
    await expect(op(data)).rejects.toMatchObject({ status: 404 });
  await expect(payment("100", [], foreign.accountId)).rejects.toMatchObject({
    status: 404,
  });
  await expect(
    payment("100", [{ invoiceId: foreign.invoiceId, amount: "100" }]),
  ).rejects.toMatchObject({ status: 404 });
  await expect(charge("100", "OTHER", foreign.accountId)).rejects.toMatchObject(
    { status: 404 },
  );
  await expect(
    charge("100", "OTHER", accountId, foreign.tenancyId),
  ).rejects.toMatchObject({ status: 404 });
  expect((await getExpenses()).expenses.map((e) => e.id)).not.toContain(
    foreign.expenseId,
  );
  expect((await getPayables()).salaries.map((s) => s.id)).not.toContain(
    foreign.salaryId,
  );
  const options = JSON.stringify(await getFinanceOptions(), (_, v) =>
    typeof v === "bigint" ? v.toString() : v,
  );
  expect(options).not.toMatch(
    /FOREIGN|email|phone|identifierLast4|tokenHash|emergency|grossPaise|netPaise/i,
  );
});
it.each(["1", "3", "4", "5"])(
  "denies role alias %s every Admin finance boundary",
  async (alias) => {
    await authenticate(alias);
    await expect(getFinancialSummary()).rejects.toMatchObject({ status: 403 });
    await expect(getFinanceRegister()).rejects.toMatchObject({ status: 403 });
    await expect(getExpenses()).rejects.toMatchObject({ status: 403 });
    await expect(getPayables()).rejects.toMatchObject({ status: 403 });
    await expect(payment()).rejects.toMatchObject({ status: 403 });
    await authenticate();
  },
);
it("enforces same-origin requests, strict property omission and transactional audit", async () => {
  const r = await financePost(
    new Request("http://localhost:3000/api/admin/finance", {
      method: "POST",
      headers: {
        origin: "https://evil.invalid",
        "content-type": "application/json",
      },
      body: "{}",
    }),
  );
  expect(r.status).toBe(403);
  const before = await db.payment.count();
  await db.$executeRawUnsafe(
    `CREATE FUNCTION finance_test_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action = 'PAYMENT_RECORDED' THEN RAISE EXCEPTION 'Deliberate test failure'; END IF; RETURN NEW; END; $$`,
  );
  await db.$executeRawUnsafe(
    'CREATE TRIGGER finance_test_audit BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION finance_test_audit_failure()',
  );
  try {
    await expect(payment()).rejects.toThrow();
    expect(await db.payment.count()).toBe(before);
  } finally {
    await db.$executeRawUnsafe(
      'DROP TRIGGER finance_test_audit ON "AuditEvent"',
    );
    await db.$executeRawUnsafe("DROP FUNCTION finance_test_audit_failure()");
  }
});
