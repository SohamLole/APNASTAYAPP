import "server-only";
import {
  createRealtime,
  pgParam,
  rawSql,
  type SealedLiveQuery,
} from "@neon/realtime/server";
import { getDb } from "@/database/client";
import { getRealtimeEnv } from "@/server/config/env";
import { requireTenant } from "@/server/authorization/guards";

export type LiveTenantNotice = {
  noticeId: string;
  readAt: Date | null;
  acknowledgedAt: Date | null;
  title: string;
  body: string;
  priority: string;
  publishedAt: Date | null;
  expiresAt: Date | null;
  acknowledgementRequired: boolean;
};

const NOTICE_QUERY = `SELECT r."noticeId" AS "noticeId",
       r."readAt" AS "readAt",
       r."acknowledgedAt" AS "acknowledgedAt",
       n.title,
       n.body,
       n.priority,
       n."publishedAt" AS "publishedAt",
       n."expiresAt" AS "expiresAt",
       n."acknowledgementRequired" AS "acknowledgementRequired"
FROM "NoticeRecipient" r
INNER JOIN "Notice" n ON n.id = r."noticeId"
WHERE r."tenantId" = $1
  AND n.status = 'PUBLISHED'
  AND (n."expiresAt" IS NULL OR n."expiresAt" > $2::timestamptz)
ORDER BY r."eligibleAt" DESC
LIMIT 30`;

function noticeQuery(tenantId: string, queryAsOf: Date) {
  return rawSql<LiveTenantNotice>(NOTICE_QUERY, [
    tenantId,
    pgParam.timestamptz(queryAsOf),
  ]);
}

function realtimeServer() {
  const env = getRealtimeEnv();
  const database = decodeURIComponent(
    new URL(env.DATABASE_URL).pathname.replace(/^\//, ""),
  );
  if (!database) throw new Error("Invalid server configuration: DATABASE_URL");
  return createRealtime({
    db: database,
    secret: env.NEON_REALTIME_SECRET,
    debugMode: process.env.NODE_ENV === "development",
  });
}

export function sealTenantNotices(tenantId: string, queryAsOf: Date) {
  return realtimeServer().seal({ query: noticeQuery(tenantId, queryAsOf) });
}

export async function loadLiveTenantNotices(): Promise<{
  initialData: LiveTenantNotice[];
  queryAsOf: string;
  realtimeUrl: string;
  sealedQuery: SealedLiveQuery<LiveTenantNotice>;
  userId: string;
}> {
  const { userId, tenantId } = await requireTenant();
  const queryAsOf = new Date();
  const [initialData, sealedQuery] = await Promise.all([
    getDb().$queryRawUnsafe<LiveTenantNotice[]>(
      NOTICE_QUERY,
      tenantId,
      queryAsOf,
    ),
    sealTenantNotices(tenantId, queryAsOf),
  ]);
  return {
    initialData,
    queryAsOf: queryAsOf.toISOString(),
    realtimeUrl: getRealtimeEnv().NEON_REALTIME_URL,
    sealedQuery,
    userId,
  };
}
