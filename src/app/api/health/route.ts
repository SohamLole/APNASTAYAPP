import { getDb } from "@/database/client";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await getDb().$queryRaw`SELECT 1`;
    return Response.json(
      { status: "ok", services: { postgres: "connected" } },
      {
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": "application/json",
        },
      },
    );
  } catch {
    console.error(JSON.stringify({ event: "healthcheck_database_failed" }));
    return Response.json(
      { status: "degraded", services: { postgres: "unavailable" } },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": "application/json",
        },
      },
    );
  }
}
