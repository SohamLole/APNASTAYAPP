import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { getDb } from "@/database/client";
import { getEnv } from "@/server/config/env";
import { hashPassword, verifyPassword, passwordPolicy } from "./password";

function createAuth() {
  const env = getEnv();
  return betterAuth({
    appName: "APNASTAY",
    baseURL: env.APP_URL,
    secret: env.AUTH_SECRET,
    trustedOrigins: [env.APP_URL],
    database: prismaAdapter(getDb(), { provider: "postgresql" }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      requireEmailVerification: true,
      minPasswordLength: passwordPolicy.min,
      maxPasswordLength: passwordPolicy.max,
      password: { hash: hashPassword, verify: verifyPassword },
      revokeSessionsOnPasswordReset: true,
    },
    session: {
      expiresIn: 60 * 60 * 12,
      updateAge: 60 * 60,
      freshAge: 60 * 15,
      cookieCache: { enabled: false },
    },
    advanced: {
      useSecureCookies: process.env.NODE_ENV === "production",
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", path: "/" },
      database: { generateId: () => crypto.randomUUID() },
    },
    user: { changeEmail: { enabled: false }, deleteUser: { enabled: false } },
    account: { accountLinking: { enabled: false } },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const user = await getDb().user.findUnique({
              where: { id: session.userId },
              select: {
                status: true,
                emailVerified: true,
                isDevelopmentFixture: true,
              },
            });
            if (
              !user ||
              user.status !== "ENABLED" ||
              !user.emailVerified ||
              (process.env.NODE_ENV === "production" &&
                user.isDevelopmentFixture)
            )
              return false;
            return { data: session };
          },
        },
      },
    },
    // All exposed endpoints additionally use an atomic shared PostgreSQL limiter.
    rateLimit: { enabled: true, window: 60, max: 20 },
    logger: {
      disabled: false,
      log: (level) => {
        // Better Auth errors may contain provider data. Keep only severity.
        if (level === "error" || level === "warn")
          console.error(JSON.stringify({ component: "auth", level }));
      },
    },
  });
}

let instance: ReturnType<typeof createAuth> | undefined;
export function getAuth() {
  return (instance ??= createAuth());
}
