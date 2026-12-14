import "server-only";

function normalizedName(value: string) {
  return value
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en-IN");
}

function dateOnly(value: Date) {
  return value.toISOString().slice(0, 10);
}

export function identityMismatch(input: {
  profileName: string;
  profileDateOfBirth: Date | null;
  verifiedName: string;
  verifiedDateOfBirth?: Date;
}) {
  if (normalizedName(input.profileName) !== normalizedName(input.verifiedName))
    return "NAME_MISMATCH" as const;
  if (
    input.profileDateOfBirth &&
    input.verifiedDateOfBirth &&
    dateOnly(input.profileDateOfBirth) !== dateOnly(input.verifiedDateOfBirth)
  )
    return "DOB_MISMATCH" as const;
  return null;
}
