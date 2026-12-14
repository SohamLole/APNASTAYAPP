export const bedStates = [
  "OCCUPIED",
  "VACANT",
  "RESERVED",
  "MAINTENANCE",
  "UNAVAILABLE",
] as const;
export type BedState = (typeof bedStates)[number];
export const bookingTransitions = {
  PENDING: ["CONFIRMED", "CANCELLED", "EXPIRED"],
  CONFIRMED: ["CHECKED_IN", "CANCELLED", "EXPIRED"],
  CHECKED_IN: ["CHECKED_OUT"],
  CANCELLED: [],
  EXPIRED: [],
  CHECKED_OUT: [],
} as const;
export type BookingState = keyof typeof bookingTransitions;
export function canChangeBooking(from: BookingState, to: BookingState) {
  return (bookingTransitions[from] as readonly string[]).includes(to);
}
export function occupancy(states: readonly string[]) {
  const counts = Object.fromEntries(
    bedStates.map((s) => [s, states.filter((v) => v === s).length]),
  ) as Record<BedState, number>;
  const operational = counts.OCCUPIED + counts.VACANT + counts.RESERVED;
  return {
    ...counts,
    total: states.length,
    operational,
    percent: operational
      ? Math.round((counts.OCCUPIED / operational) * 1000) / 10
      : 0,
  };
}
export function businessToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
export const dateValue = (day: string) => new Date(`${day}T00:00:00Z`);
export const dayValue = (date: Date | null) =>
  date?.toISOString().slice(0, 10) ?? null;
export function label(value: string) {
  return value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^./, (c) => c.toUpperCase());
}
