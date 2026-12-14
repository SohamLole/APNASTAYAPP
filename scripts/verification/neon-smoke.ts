import "dotenv/config";
import { readdir } from "node:fs/promises";
import { createRealtime, rawSql } from "@neon/realtime/server";
import { getDb } from "@/database/client";
import { getRealtimeEnv } from "@/server/config/env";

type RealtimeProbe = { id: string };

const env = getRealtimeEnv();
const expectedMigrationCount = (
  await readdir("prisma/migrations", { withFileTypes: true })
).filter((entry) => entry.isDirectory()).length;
const databaseName = decodeURIComponent(
  new URL(env.DATABASE_URL).pathname.replace(/^\//, ""),
);
if (!databaseName) throw new Error("DATABASE_URL has no database name");

const postgres = getDb();
const realtime = createRealtime({
  db: databaseName,
  debugMode: true,
  secret: env.NEON_REALTIME_SECRET,
  url: env.NEON_REALTIME_URL,
});

try {
  const databaseProbe = await postgres.$queryRaw<
    {
      databaseName: string;
      failedMigrationCount: number;
      migrationCount: number;
      tableCount: number;
    }[]
  >`SELECT current_database() AS "databaseName",
            (SELECT COUNT(*)::int
             FROM information_schema.tables
             WHERE table_schema = current_schema()) AS "tableCount",
            (SELECT COUNT(*)::int
             FROM "_prisma_migrations"
             WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)
              AS "migrationCount",
            (SELECT COUNT(*)::int
             FROM "_prisma_migrations"
             WHERE finished_at IS NULL AND rolled_back_at IS NULL)
              AS "failedMigrationCount"`;
  const database = databaseProbe[0];
  if (
    !database ||
    database.databaseName !== databaseName ||
    database.migrationCount !== expectedMigrationCount ||
    database.failedMigrationCount !== 0
  ) {
    throw new Error("Postgres probe reached an unexpected database");
  }

  const subscription = await realtime.subscribe(
    rawSql<RealtimeProbe>(
      `SELECT id FROM "Notice" ORDER BY id LIMIT 1`,
    ),
  );
  try {
    await subscription.awaitRows(() => true, 20_000);
    const snapshot = subscription.getSnapshot();
    console.log(
      JSON.stringify({
        postgres: {
          database: database.databaseName,
          failedMigrationCount: database.failedMigrationCount,
          migrationCount: database.migrationCount,
          status: "connected",
          tableCount: database.tableCount,
        },
        realtime: {
          rowCount: snapshot.data?.length ?? 0,
          status: snapshot.status,
        },
      }),
    );
  } finally {
    subscription.unsubscribe();
  }
} finally {
  realtime.close();
  await postgres.$disconnect();
}
