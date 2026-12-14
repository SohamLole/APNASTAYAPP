import { describe, expect, it } from "vitest";
import {
  allocateBasisPoints,
  allocateProportionally,
  formatPaise,
  parseAmount,
  percentage,
  subtractMoney,
  inr,
  validateAllocation,
} from "@/shared/money";
import {
  depositBalance,
  financialPeriod,
  invoiceBalance,
  monthPeriod,
  prorateRent,
  todayIn,
} from "@/domain/billing/domain";
import { financeSchema } from "@/domain/billing/schemas";
describe("exact accounting money", () => {
  it.each([
    ["0.01", 1n],
    ["12500.50", 1250050n],
    ["999999999.99", 99999999999n],
  ])("parses %s without floats", (input, result) =>
    expect(parseAmount(input)).toBe(result),
  );
  it.each([
    "1e6",
    "-1",
    "1.001",
    "NaN",
    "Infinity",
    "1000000000",
    ".01",
    "1,000",
    " 10 ",
  ])("rejects %s", (value) => expect(() => parseAmount(value)).toThrow());
  it("subtracts and formats exact amounts", () => {
    expect(subtractMoney(inr("100.01"), inr("99.99")).paise).toBe(2n);
    expect(formatPaise(1250050n)).toContain("12,500.50");
  });
  it("preserves every paise in split and percentage allocations", () => {
    expect(allocateProportionally(101n, [60n, 40n])).toEqual([61n, 40n]);
    expect(allocateBasisPoints(1800000n, [6000n, 4000n])).toEqual([
      1080000n,
      720000n,
    ]);
    expect(() => allocateBasisPoints(100n, [6000n, 5000n])).toThrow();
  });
  it("rejects over-allocation and negative allocation", () => {
    expect(() => validateAllocation(0n, 100n, 100n)).toThrow();
    expect(() => validateAllocation(101n, 100n, 1000n)).toThrow();
    expect(() => validateAllocation(101n, 1000n, 100n)).toThrow();
  });
  it("handles withholding, credit and deposit balances", () => {
    expect(
      invoiceBalance(
        10000000n,
        9000000n,
        1000000n,
        "ISSUED",
        "2026-09-05",
        "2026-09-15",
      ),
    ).toEqual({ outstanding: 0n, status: "PAID" });
    expect(depositBalance(1000000n, 650000n, 350000n)).toBe(0n);
    expect(() => depositBalance(100n, 99n, 2n)).toThrow();
  });
  it("has defined partial, overdue and void states", () => {
    expect(
      invoiceBalance(
        1500000n,
        1000000n,
        0n,
        "ISSUED",
        "2026-09-20",
        "2026-09-15",
      ).status,
    ).toBe("PARTIALLY_PAID");
    expect(
      invoiceBalance(
        1500000n,
        1000000n,
        0n,
        "ISSUED",
        "2026-09-05",
        "2026-09-15",
      ).status,
    ).toBe("OVERDUE");
    expect(
      invoiceBalance(100n, 0n, 0n, "VOID", "2026-09-05", "2026-09-15"),
    ).toEqual({ outstanding: 0n, status: "VOID" });
  });
  it("does not invent a collection rate with no billed rent", () => {
    expect(percentage(0n, 0n)).toBeNull();
    expect(percentage(560000n, 800000n)).toBe("70.00%");
  });
});
describe("property calendar and rent rules", () => {
  it("uses the business date across UTC midnight", () =>
    expect(todayIn("Asia/Kolkata", new Date("2026-09-14T19:00:00Z"))).toBe(
      "2026-09-15",
    ));
  it("validates custom ranges and leap months", () => {
    expect(monthPeriod("2028-02")).toEqual({
      start: "2028-02-01",
      end: "2028-03-01",
    });
    expect(() =>
      financialPeriod({
        period: "custom",
        from: "2026-02-30",
        to: "2026-03-01",
      }),
    ).toThrow();
    expect(() =>
      financialPeriod({
        period: "custom",
        from: "2024-01-01",
        to: "2026-01-01",
      }),
    ).toThrow();
  });
  it.each([
    ["month", "2026-09-01", "2026-10-01"],
    ["last", "2026-08-01", "2026-09-01"],
    ["three", "2026-07-01", "2026-10-01"],
    ["six", "2026-04-01", "2026-10-01"],
    ["year", "2026-01-01", "2026-10-01"],
  ])("resolves %s", (period, start, end) =>
    expect(financialPeriod({ period }, "2026-09-15")).toMatchObject({
      start,
      end,
    }),
  );
  it("supports explicit full-month and daily rules", () => {
    expect(
      prorateRent(1800000n, [1200000n, 600000n], 15, 30, "FULL_MONTH"),
    ).toEqual([1200000n, 600000n]);
    expect(
      prorateRent(1800000n, [1200000n, 600000n], 15, 30, "DAILY_PRORATION"),
    ).toEqual([600000n, 300000n]);
    expect(
      prorateRent(101n, [60n, 41n], 1, 30, "DAILY_PRORATION").reduce(
        (s, n) => s + n,
        0n,
      ),
    ).toBe(3n);
    expect(() => prorateRent(100n, [60n, 50n], 15, 30, "FULL_MONTH")).toThrow();
  });
  it("rejects property injection and duplicate allocation rows", () => {
    const payload = {
      action: "payment.record",
      key: "10000000-0000-4000-a000-000000000001",
      payerBillingAccountId: "10000000-0000-4000-a000-000000000002",
      amount: "10",
      date: "2026-09-15",
      method: "CASH",
      allocations: [],
    };
    expect(
      financeSchema.safeParse({ ...payload, propertyId: "foreign" }).success,
    ).toBe(false);
    const a = {
      invoiceId: "10000000-0000-4000-a000-000000000003",
      amount: "1",
    };
    expect(
      financeSchema.safeParse({ ...payload, allocations: [a, a] }).success,
    ).toBe(false);
  });
});
