export class ScheduleInputError extends Error {}
export function localDateTimeValue(value: Date | string, timeZone: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date(value))
    .replace(" ", "T");
}
export function localDateTimeToIso(value: string, timeZone: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))
    throw new ScheduleInputError("Enter a valid local date and time.");
  const target = Date.parse(value + "Z");
  const format = (instant: number) =>
    new Intl.DateTimeFormat("sv-SE", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .format(new Date(instant))
      .replace(" ", "T");
  let instant = target;
  for (let i = 0; i < 3; i++)
    instant += target - Date.parse(format(instant) + "Z");
  if (format(instant) !== value)
    throw new ScheduleInputError(
      "This local time does not exist in the property timezone.",
    );
  return new Date(instant).toISOString();
}
export function timeLabel(value: Date | string, timeZone: string) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
