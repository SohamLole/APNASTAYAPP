import "dotenv/config";
import { getDb } from "@/database/client";
import { getEnv } from "@/server/config/env";

if (process.env.NODE_ENV !== "production") {
  throw new Error("deploy:check must run with NODE_ENV=production.");
}

const env = getEnv();
const database = getDb();

try {
  await database.$queryRaw`SELECT 1`;
  const capabilities = {
    database: "reachable",
    databasePoolMaxPerInstance: env.DB_POOL_MAX,
    neonPooledConnection: new URL(env.DATABASE_URL).hostname.endsWith(
      ".neon.tech",
    )
      ? new URL(env.DATABASE_URL).hostname.includes("-pooler.")
      : null,
    email: "smtp-configured",
    trustedProxyHeader: env.TRUSTED_PROXY_IP_HEADER,
    digiLocker: Boolean(env.DIGILOCKER_CLIENT_ID),
    uidaiOffline: env.UIDAI_OFFLINE_ENABLED === "true",
    privateDocumentStorage: false,
    malwareScanner: false,
    publicMediaObjectStorage: false,
  };
  console.log(JSON.stringify({ deploymentCheck: "passed", capabilities }));
} finally {
  await database.$disconnect();
}
