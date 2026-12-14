import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "@/server/config/env";

const globalDb = globalThis as unknown as { apnastayDb?: PrismaClient };
export function getDb(): PrismaClient {
  if (!globalDb.apnastayDb) {
    const env = getEnv();
    globalDb.apnastayDb = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: env.DATABASE_URL.replace(
          "sslmode=require",
          "sslmode=verify-full",
        ),
        max: env.DB_POOL_MAX,
        connectionTimeoutMillis: 5000,
        idleTimeoutMillis: 30000,
      }),
    });
  }
  return globalDb.apnastayDb;
}
