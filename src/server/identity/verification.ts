import "server-only";

export type IdentityMethod =
  | "DIGILOCKER"
  | "UIDAI_OFFLINE_EKYC"
  | "PAN_AUTHORIZED_PROVIDER"
  | "MANUAL_DOCUMENT"
  | "DEVELOPMENT_MOCK";
export type VerificationResult = {
  status:
    | "PENDING"
    | "IN_PROGRESS"
    | "VERIFIED"
    | "MANUALLY_REVIEWED"
    | "FAILED"
    | "EXPIRED"
    | "REQUIRES_REVIEW";
  assurance:
    | "NONE"
    | "MANUAL_REVIEW"
    | "DOCUMENT_SOURCE"
    | "GOVERNMENT_BACKED"
    | "DEVELOPMENT_MOCK";
  providerReference?: string;
  identifierLast4?: string;
  verifiedName?: string;
  verifiedDateOfBirth?: Date;
  verifiedAt?: Date;
  expiresAt?: Date;
  failureCode?: string;
};

// Provider inputs and consent artifacts must be designed with the approved provider.
// A document upload alone is never a VerificationResult with VERIFIED status.
export interface IdentityVerificationProvider {
  readonly method: IdentityMethod;
  readonly available: boolean;
  checkStatus(verificationId: string): Promise<VerificationResult>;
}

export function identityProvider(): never {
  throw new Error(
    "An approved identity verification provider has not been configured.",
  );
}

export function validateAssurance(
  method: IdentityMethod,
  result: VerificationResult,
) {
  if (method === "MANUAL_DOCUMENT" && result.assurance === "GOVERNMENT_BACKED")
    throw new Error("Manual review cannot confer government assurance.");
  if (method === "DEVELOPMENT_MOCK" && result.assurance !== "DEVELOPMENT_MOCK")
    throw new Error("Development simulation must retain mock assurance.");
  if (method !== "DEVELOPMENT_MOCK" && result.assurance === "DEVELOPMENT_MOCK")
    throw new Error("Mock assurance is development-only.");
  if (
    result.status === "MANUALLY_REVIEWED" &&
    (method !== "MANUAL_DOCUMENT" || result.assurance !== "MANUAL_REVIEW")
  )
    throw new Error("Manual review must retain manual assurance.");
  if (
    result.status === "VERIFIED" &&
    ["DIGILOCKER", "UIDAI_OFFLINE_EKYC", "PAN_AUTHORIZED_PROVIDER"].includes(
      method,
    ) &&
    result.assurance !== "GOVERNMENT_BACKED"
  )
    throw new Error(
      "Provider verification requires provider-backed assurance.",
    );
  if (
    ["VERIFIED", "MANUALLY_REVIEWED"].includes(result.status) &&
    (!result.verifiedAt || result.assurance === "NONE")
  )
    throw new Error("Verification evidence is required.");
  if (result.identifierLast4 && !/^\d{4}$/.test(result.identifierLast4))
    throw new Error("Only four masked identifier digits are permitted.");
}
