import "server-only";

export type PanProviderResult = {
  outcome: "VERIFIED" | "FAILED" | "REQUIRES_REVIEW";
  providerReference?: string;
  verifiedName?: string;
  failureCode?: "NOT_FOUND" | "DETAILS_MISMATCH" | "PROVIDER_UNAVAILABLE";
};

export interface PanVerificationProvider {
  readonly name: string;
  readonly available: boolean;
  verify(input: {
    pan: string;
    legalName: string;
    idempotencyKey: string;
  }): Promise<PanProviderResult>;
}

class UnconfiguredPanProvider implements PanVerificationProvider {
  readonly name = "UNCONFIGURED";
  readonly available = false;

  async verify(): Promise<PanProviderResult> {
    return { outcome: "FAILED", failureCode: "PROVIDER_UNAVAILABLE" };
  }
}

// Add an approved provider adapter here. Full PAN values must remain transient input
// and normalized results must never contain them.
export function panProvider(): PanVerificationProvider {
  return new UnconfiguredPanProvider();
}
