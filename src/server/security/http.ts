import "server-only";
import { z } from "zod";
import { getEnv } from "@/server/config/env";
import { logServerError } from "./diagnostics";
import {
  AccessError,
  InputError,
  RateLimitError,
  OperationError,
} from "./errors";

export function requireSameOrigin(request: Request) {
  if (
    request.headers.get("origin") !== new URL(getEnv().APP_URL).origin ||
    request.headers.get("sec-fetch-site") === "cross-site"
  ) {
    throw new AccessError(403);
  }
}

export async function readJson<T>(
  request: Request,
  schema: z.ZodType<T>,
  maxBytes = 8192,
): Promise<T> {
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    throw new InputError();
  if (!request.body) throw new InputError();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      throw new InputError();
    }
    chunks.push(value);
  }
  try {
    return schema.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  } catch {
    throw new InputError();
  }
}

export function privateJson(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function errorResponse(error: unknown) {
  if (error instanceof OperationError)
    return privateJson({ error: error.message }, 409);
  if (error instanceof AccessError)
    return privateJson({ error: "Access unavailable." }, error.status);
  if (error instanceof InputError || error instanceof z.ZodError)
    return privateJson({ error: "Check your details and try again." }, 400);
  if (error instanceof RateLimitError)
    return privateJson({ error: "Please wait before trying again." }, 429);
  const errorId = logServerError("request_failed", error);
  return privateJson(
    {
      error: "This request could not be completed. Please try again.",
      errorId,
    },
    500,
  );
}
