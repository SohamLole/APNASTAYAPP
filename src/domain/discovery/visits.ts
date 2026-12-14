import { z } from "zod";
import { localDateTimeValue } from "@/domain/operations/time";

export const moveInDateSchema = z.iso.date();
export const visitWindowSchema = z.enum(["MORNING", "AFTERNOON", "EVENING"]);
export const visitWindowLabels = {
  MORNING: "Morning (9 am–12 pm)",
  AFTERNOON: "Afternoon (12–4 pm)",
  EVENING: "Evening (4–7 pm)",
} satisfies Record<z.infer<typeof visitWindowSchema>, string>;

export const visitStatusSchema = z.enum([
  "REQUESTED",
  "CONFIRMED",
  "DECLINED",
  "CANCELLED",
]);
export const visitStatusLabels = {
  REQUESTED: "Visit requested",
  CONFIRMED: "Visit confirmed",
  DECLINED: "Visit declined",
  CANCELLED: "Visit cancelled",
} satisfies Record<z.infer<typeof visitStatusSchema>, string>;

export const visitRequestSchema = z.strictObject({
  moveIn: moveInDateSchema.optional(),
  date: z.iso.date(),
  window: visitWindowSchema,
});

export function visitDates(timeZone: string, now = new Date()) {
  const today = localDateTimeValue(now, timeZone).slice(0, 10);
  function plusDays(days: number) {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }
  return { today, firstVisit: plusDays(1), lastVisit: plusDays(90) };
}
