export const defaultTimeZone = "Asia/Kolkata";
export function formatTimestamp(date: Date, timeZone = defaultTimeZone) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(date);
}
export function formatBusinessDate(isoDate: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate))
    throw new Error("Expected an ISO calendar date");
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${isoDate}T00:00:00Z`));
}
