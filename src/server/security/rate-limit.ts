import "server-only";
import { createHmac } from "node:crypto";
import { getDb } from "@/database/client";
import { getEnv } from "@/server/config/env";
import { RateLimitError } from "./errors";

export async function consumeLimit(
  namespace: string,
  identifier: string,
  max: number,
  windowSeconds: number,
) {
  const key = createHmac("sha256", getEnv().AUTH_SECRET)
    .update(`${namespace}:${identifier}`)
    .digest("hex");
  const rows = await getDb().$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimitBucket" ("key", "count", "expiresAt")
    VALUES (${key}, 1, NOW() + ${windowSeconds} * INTERVAL '1 second')
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimitBucket"."expiresAt" <= NOW() THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
      "expiresAt" = CASE WHEN "RateLimitBucket"."expiresAt" <= NOW() THEN NOW() + ${windowSeconds} * INTERVAL '1 second' ELSE "RateLimitBucket"."expiresAt" END
    RETURNING "count"`;
  if (!rows[0] || rows[0].count > max) throw new RateLimitError();
}

export async function limitRequest(
  request: Request,
  namespace: string,
  max = 20,
) {
  const header = getEnv().TRUSTED_PROXY_IP_HEADER;
  // Only configure a header if the trusted ingress strips/replaces visitor values.
  // Without that contract, a shared bucket fails closed rather than trusting spoofable IPs.
  const address =
    (header ? request.headers.get(header)?.split(",")[0]?.trim() : undefined) ??
    "unattributed";
  await consumeLimit(namespace, address, max, 60);
}
