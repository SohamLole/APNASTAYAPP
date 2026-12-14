export type Money = Readonly<{ paise: bigint; currency: "INR" }>;
export function inr(value: string): Money {
  if (!/^-?\d+(\.\d{1,2})?$/.test(value))
    throw new Error(
      "Use a decimal INR string with at most two fractional digits.",
    );
  const negative = value.startsWith("-");
  const [whole, fraction = ""] = value.replace(/^-/, "").split(".");
  return {
    paise:
      (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))) *
      (negative ? -1n : 1n),
    currency: "INR",
  };
}
export function addMoney(...values: Money[]): Money {
  if (values.some((value) => value.currency !== "INR"))
    throw new Error("Currency mismatch");
  return {
    paise: values.reduce((sum, value) => sum + value.paise, 0n),
    currency: "INR",
  };
}
export function formatMoney(value: Money): string {
  // Format the integer BigInt with Intl, replacing only its fractional part.
  const absolute = value.paise < 0n ? -value.paise : value.paise;
  const parts = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: value.currency,
    minimumFractionDigits: 2,
  }).formatToParts(absolute / 100n);
  return (
    (value.paise < 0n ? "−" : "") +
    parts
      .map((part) =>
        part.type === "fraction"
          ? (absolute % 100n).toString().padStart(2, "0")
          : part.value,
      )
      .join("")
  );
}
export function subtractMoney(value: Money, other: Money): Money {
  return addMoney(value, { ...other, paise: -other.paise });
}
export const maximumPaise = 99999999999n;
export function parseAmount(value: string, allowZero = false): bigint {
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value))
    throw new Error("Enter rupees with at most two decimal places.");
  const amount = inr(value).paise;
  if (amount > maximumPaise || (allowZero ? amount < 0n : amount <= 0n))
    throw new Error("Enter an amount within the permitted range.");
  return amount;
}
export const formatPaise = (paise: bigint) =>
  formatMoney({ paise, currency: "INR" });
export const rupeesInput = (paise: bigint) =>
  `${paise / 100n}.${(paise % 100n).toString().padStart(2, "0")}`;
export const sumPaise = (values: readonly bigint[]) =>
  values.reduce((sum, v) => sum + v, 0n);
export function validateAllocation(
  amount: bigint,
  available: bigint,
  outstanding: bigint,
) {
  if (amount <= 0n || amount > available || amount > outstanding)
    throw new Error(
      "Allocation must be positive and within the payment and invoice balances.",
    );
}
// Largest remainder method; input order breaks ties, preserving every paise.
export function allocateProportionally(
  total: bigint,
  weights: readonly bigint[],
) {
  const denominator = sumPaise(weights);
  if (
    total < 0n ||
    !weights.length ||
    weights.some((w) => w < 0n) ||
    denominator <= 0n
  )
    throw new Error("Invalid allocation weights.");
  const result = weights.map((w) => (total * w) / denominator);
  const ranked = weights
    .map((w, i) => ({ i, remainder: (total * w) % denominator }))
    .sort((a, b) =>
      a.remainder === b.remainder
        ? a.i - b.i
        : a.remainder > b.remainder
          ? -1
          : 1,
    );
  let remaining = total - sumPaise(result);
  for (const { i } of ranked) {
    if (!remaining) break;
    result[i]++;
    remaining--;
  }
  return result;
}
export function allocateBasisPoints(
  total: bigint,
  basisPoints: readonly bigint[],
) {
  if (sumPaise(basisPoints) !== 10000n)
    throw new Error("Percentages must total exactly 100%.");
  return allocateProportionally(total, basisPoints);
}
// Display-only ratio computed in integer hundredths of one percent.
export function percentage(
  numerator: bigint,
  denominator: bigint,
): string | null {
  if (denominator <= 0n) return null;
  const hundredths = (numerator * 10000n) / denominator;
  return `${hundredths / 100n}.${(hundredths % 100n).toString().padStart(2, "0")}%`;
}
