// Persistence is authoritative. Browser DTOs serialize exact paise as decimal strings.
export type {
  Invoice,
  Payment,
  PaymentAllocation,
} from "@/generated/prisma/client";
