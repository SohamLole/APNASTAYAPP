import "dotenv/config";
import { getDb } from "@/database/client";

const database = getDb();
try {
  const result = await database.rateLimitBucket.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });
  console.log(
    JSON.stringify({ event: "rate_limit_cleanup", deleted: result.count }),
  );
} finally {
  await database.$disconnect();
}
