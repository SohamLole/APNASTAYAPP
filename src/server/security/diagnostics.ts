import "server-only";

function field(value: unknown, key: string): unknown {
  return value && typeof value === "object" && key in value
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

function safeCode(value: unknown) {
  return typeof value === "string" &&
    (/^P\d{4}$/.test(value) ||
      /^[0-9][0-9A-Z]{4}$/.test(value) ||
      [
        "ECONNREFUSED",
        "ECONNRESET",
        "ETIMEDOUT",
        "ENOTFOUND",
        "EACCES",
      ].includes(value))
    ? value
    : undefined;
}

export function logServerError(
  event:
    | "request_failed"
    | "server_render_failed"
    | "public_search_unavailable"
    | "public_discovery_unavailable",
  error: unknown,
) {
  const errorId = crypto.randomUUID();
  const name = field(error, "name");
  const errorType =
    typeof name === "string" &&
    [
      "PrismaClientKnownRequestError",
      "PrismaClientUnknownRequestError",
      "PrismaClientInitializationError",
      "PrismaClientValidationError",
      "TypeError",
      "RangeError",
      "Error",
    ].includes(name)
      ? name
      : "UnknownError";
  const meta = field(error, "meta");
  const digest = field(error, "digest");
  console.error(
    JSON.stringify({
      event,
      errorId,
      errorType,
      digest:
        typeof digest === "string" && /^[0-9a-f]{1,64}$/i.test(digest)
          ? digest
          : undefined,
      code: safeCode(field(error, "code")),
      databaseCode:
        safeCode(field(meta, "code")) ??
        safeCode(
          field(
            field(field(meta, "driverAdapterError"), "cause"),
            "originalCode",
          ),
        ),
    }),
  );
  // Messages, stacks, SQL, metadata and connection strings are never logged.
  return errorId;
}
