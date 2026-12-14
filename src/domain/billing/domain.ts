import { z } from "zod";
import { allocateProportionally, sumPaise } from "@/shared/money";
import { defaultTimeZone } from "@/shared/dates";

export const day = (date: Date) => date.toISOString().slice(0, 10);
export const date = (value: string) =>
  new Date(`${z.iso.date().parse(value)}T00:00:00Z`);
export function todayIn(timeZone = defaultTimeZone, now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
export function shiftDays(value: string, days: number) {
  return day(new Date(date(value).getTime() + days * 86400000));
}
export function monthPeriod(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
    throw new Error("Choose a valid rent month.");
  const start = `${month}-01`;
  const end = day(
    new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1)),
  );
  return { start, end };
}
export const periods = {
  month: "This Month",
  last: "Last Month",
  three: "Last 3 Months",
  six: "Last 6 Months",
  year: "This Year",
  custom: "Custom Range",
} as const;
export type Period = {
  key: keyof typeof periods;
  start: string;
  end: string;
  label: string;
};
export function financialPeriod(
  input: Record<string, string | string[] | undefined> = {},
  today = todayIn(),
): Period {
  const key = z
    .enum(["month", "last", "three", "six", "year", "custom"])
    .catch("month")
    .parse(input.period);
  const month = monthPeriod(today.slice(0, 7));
  let start = month.start,
    end = month.end;
  if (key === "custom") {
    start = z.iso.date().parse(input.from);
    end = shiftDays(z.iso.date().parse(input.to), 1);
  } else if (key === "year") start = `${today.slice(0, 4)}-01-01`;
  else if (key !== "month") {
    const offset = key === "last" ? 1 : key === "three" ? 2 : 5;
    start = day(
      new Date(
        Date.UTC(
          Number(today.slice(0, 4)),
          Number(today.slice(5, 7)) - 1 - offset,
          1,
        ),
      ),
    );
    if (key === "last") end = month.start;
  }
  if (
    start >= end ||
    date(end).getTime() - date(start).getTime() > 366 * 86400000
  )
    throw new Error("Choose a date range of 1 to 366 days.");
  return { key, start, end, label: periods[key] };
}
export function invoiceBalance(
  total: bigint,
  paid: bigint,
  credit: bigint,
  state: string,
  due: string,
  today: string,
) {
  const outstanding = state === "VOID" ? 0n : total - paid - credit;
  if (outstanding < 0n) throw new Error("Invoice is over-settled.");
  const status =
    state !== "ISSUED"
      ? state
      : outstanding === 0n
        ? "PAID"
        : due < today
          ? "OVERDUE"
          : paid + credit > 0n
            ? "PARTIALLY_PAID"
            : "ISSUED";
  return { outstanding, status };
}
export function prorateRent(
  monthly: bigint,
  shares: readonly bigint[],
  occupiedDays: number,
  monthDays: number,
  mode: "FULL_MONTH" | "DAILY_PRORATION",
) {
  if (
    sumPaise(shares) !== monthly ||
    monthly <= 0n ||
    shares.some((v) => v <= 0n)
  )
    throw new Error("Responsibilities must equal the agreed monthly rent.");
  if (
    !Number.isInteger(occupiedDays) ||
    occupiedDays <= 0 ||
    occupiedDays > monthDays
  )
    throw new Error("Invalid occupied days.");
  const total =
    mode === "FULL_MONTH"
      ? monthly
      : (monthly * BigInt(occupiedDays) * 2n + BigInt(monthDays)) /
        (2n * BigInt(monthDays));
  return allocateProportionally(total, shares);
}
export function depositBalance(
  received: bigint,
  refunded: bigint,
  deducted: bigint,
) {
  if (
    [received, refunded, deducted].some((v) => v < 0n) ||
    refunded + deducted > received
  )
    throw new Error("Invalid deposit settlement.");
  return received - refunded - deducted;
}
