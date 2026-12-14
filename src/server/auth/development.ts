import "server-only";
import { createHmac } from "node:crypto";
import { getEnv } from "@/server/config/env";
import { getDb } from "@/database/client";

export function developmentLoginEnabled() {
  const env = getEnv();
  return (
    ["development", "test"].includes(process.env.NODE_ENV ?? "") &&
    env.APNASTAY_DEV_LOGIN_ENABLED === "true" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(new URL(env.APP_URL).hostname)
  );
}
// Secret-derived, high-entropy credential. Never returned to the browser or logged.
export function developmentPassword(alias: string) {
  if (!developmentLoginEnabled())
    throw new Error("Development login unavailable.");
  return createHmac("sha256", getEnv().AUTH_SECRET)
    .update(`apnastay-local-fixture-v1:${alias}`)
    .digest("base64url");
}
export async function resolveDevelopmentLogin(alias: string, password: string) {
  if (
    !developmentLoginEnabled() ||
    !/^[1-5]$/.test(alias) ||
    password !== alias
  )
    return null;
  const email = `dev-${alias}@example.invalid`;
  const user = await getDb().user.findFirst({
    where: {
      email,
      isDevelopmentFixture: true,
      status: "ENABLED",
      emailVerified: true,
    },
    select: { id: true },
  });
  return user ? { email, password: developmentPassword(alias) } : null;
}
