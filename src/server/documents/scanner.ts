import "server-only";
import { fictionalPdf } from "@/domain/documents/validation";
export type ScanResult = {
  outcome: "PENDING" | "CLEAN" | "INFECTED";
  provider: string;
};
export interface MalwareScanner {
  scan(bytes: Uint8Array): Promise<ScanResult>;
}
export function malwareScanner(): MalwareScanner {
  return {
    async scan(bytes) {
      // Explicit test double: only the bundled, exact fictional PDF can be approved.
      // Never certify arbitrary uploads as clean when no antivirus provider is configured.
      if (
        process.env.NODE_ENV !== "production" &&
        process.env.DOCUMENT_SCANNER === "development-fixture" &&
        Buffer.from(bytes).equals(fictionalPdf)
      )
        return { outcome: "CLEAN", provider: "DEVELOPMENT_FIXTURE_MOCK" };
      return { outcome: "PENDING", provider: "UNCONFIGURED" };
    },
  };
}
