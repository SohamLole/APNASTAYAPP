const metadataValues = {
  reason: [
    "bootstrap",
    "invitation",
    "email_change",
    "permission_change",
    "operator_action",
  ],
  kind: ["TENANT", "PROPERTY_ADMIN", "SUPER_ADMIN_BOOTSTRAP", "PARTNER_REGISTRATION", "PARTNER_MEMBER"],
  source: ["manual", "development", "partner"],
  delivery: ["sent", "failed"],
  publicListing: ["published", "hidden"],
  enquiryStatus: ["NEW", "CONTACTED", "CLOSED"],
  visitStatus: ["CONFIRMED", "DECLINED", "CANCELLED"],
} as const;

// An allowlist of both keys and values: arbitrary strings cannot smuggle PII.
export function redactAuditMetadata(
  input: Record<string, unknown>,
): Record<string, string> {
  const output: Record<string, string> = {};
  for (const key of Object.keys(
    metadataValues,
  ) as (keyof typeof metadataValues)[]) {
    const value = input[key];
    if (
      typeof value === "string" &&
      (metadataValues[key] as readonly string[]).includes(value)
    )
      output[key] = value;
  }
  return output;
}
