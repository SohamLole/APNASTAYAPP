import { expect, it } from "vitest";
import { inr, addMoney, formatMoney } from "@/shared/money";
import { formatTimestamp } from "@/shared/dates";

it("keeps split corporate and tenant rent exact", () => {
  expect(addMoney(inr("12000"), inr("6000")).paise).toBe(inr("18000").paise);
});
it("avoids rounding errors and handles values above Number.MAX_SAFE_INTEGER", () => {
  expect(addMoney(inr("0.1"), inr("0.2")).paise).toBe(30n);
  expect(formatMoney(inr("9007199254740993.01"))).toBe(
    "₹9,00,71,99,25,47,40,993.01",
  );
});
it("formats INR centrally and rejects excessive precision", () => {
  expect(formatMoney(inr("18000"))).toBe("₹18,000.00");
  expect(formatMoney(inr("-0.01"))).toBe("−₹0.01");
  expect(() => inr("1.001")).toThrow();
});
it("uses the configured business timezone for UTC timestamps", () => {
  expect(formatTimestamp(new Date("2026-09-10T00:00:00Z"))).toContain("5:30");
});
