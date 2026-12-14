export const kinds = ["MAINTENANCE", "COMPLAINT", "REQUEST"] as const;
export type Kind = (typeof kinds)[number];
export const categories = {
  MAINTENANCE: [
    "PLUMBING",
    "ELECTRICAL",
    "INTERNET_WIFI",
    "APPLIANCE",
    "FURNITURE",
    "CLEANING",
    "PEST_CONTROL",
    "ROOM_REPAIR",
    "COMMON_AREA",
    "OTHER",
  ],
  COMPLAINT: [
    "CLEANLINESS",
    "NOISE",
    "ROOMMATE",
    "STAFF_BEHAVIOR",
    "SERVICE",
    "SAFETY",
    "POLICY",
    "OTHER",
  ],
  REQUEST: [
    "ROOM_CHANGE",
    "PARKING",
    "DOCUMENT",
    "VISITOR",
    "SERVICE",
    "OTHER",
  ],
} as const;
export const priorities = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;
export const staffRoles = [
  "PROPERTY_MANAGER",
  "CARETAKER",
  "HOUSEKEEPING",
  "SECURITY",
  "MAINTENANCE",
  "OTHER",
] as const;
export const transitions: Record<Kind, Record<string, readonly string[]>> = {
  MAINTENANCE: {
    OPEN: ["ACKNOWLEDGED", "SCHEDULED", "IN_PROGRESS", "CANCELLED"],
    ACKNOWLEDGED: ["SCHEDULED", "IN_PROGRESS", "CANCELLED"],
    SCHEDULED: ["IN_PROGRESS", "WAITING", "CANCELLED"],
    IN_PROGRESS: ["WAITING", "RESOLVED", "CANCELLED"],
    WAITING: ["SCHEDULED", "IN_PROGRESS", "CANCELLED"],
    RESOLVED: ["CLOSED"],
    CLOSED: [],
    CANCELLED: [],
  },
  COMPLAINT: {
    OPEN: ["UNDER_REVIEW", "CANCELLED"],
    UNDER_REVIEW: ["ACTION_REQUIRED", "RESOLVED", "REJECTED", "CANCELLED"],
    ACTION_REQUIRED: ["UNDER_REVIEW", "RESOLVED", "CANCELLED"],
    RESOLVED: ["CLOSED"],
    CLOSED: [],
    REJECTED: [],
    CANCELLED: [],
  },
  REQUEST: {
    SUBMITTED: ["UNDER_REVIEW", "CANCELLED"],
    UNDER_REVIEW: ["APPROVED", "REJECTED", "CANCELLED"],
    APPROVED: ["IN_PROGRESS", "CANCELLED"],
    IN_PROGRESS: ["COMPLETED", "CANCELLED"],
    COMPLETED: [],
    REJECTED: [],
    CANCELLED: [],
  },
};
export const terminal = ["CLOSED", "CANCELLED", "REJECTED", "COMPLETED"];
export const inactive = [...terminal, "RESOLVED"];
export function canTransition(kind: Kind, from: string, to: string) {
  return transitions[kind][from]?.includes(to) ?? false;
}
export const operationPaths: Record<Kind, string> = {
  MAINTENANCE: "maintenance",
  COMPLAINT: "complaints",
  REQUEST: "requests",
};
export const operationNames: Record<Kind, string> = {
  MAINTENANCE: "Maintenance",
  COMPLAINT: "Complaints",
  REQUEST: "Requests",
};
export const documentCategories = [
  "TENANT_IDENTITY",
  "TENANT_EMPLOYMENT",
  "TENANCY_AGREEMENT",
  "PROPERTY_DOCUMENT",
  "BILL",
  "EXPENSE_RECEIPT",
  "MAINTENANCE_ATTACHMENT",
  "COMPLAINT_ATTACHMENT",
  "REQUEST_ATTACHMENT",
  "STAFF_DOCUMENT",
  "SALARY_PROOF",
] as const;
export function noticeState(
  notice: { status: string; expiresAt: Date | null },
  now = new Date(),
) {
  return notice.status === "PUBLISHED" &&
    notice.expiresAt &&
    notice.expiresAt <= now
    ? "EXPIRED"
    : notice.status;
}
