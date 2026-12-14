import "dotenv/config";
import { getDb } from "../../src/database/client";
import { seedDevelopmentFixtures } from "../../src/server/services/development/fixtures";

if (process.env.NODE_ENV === undefined)
  process.env = { ...process.env, NODE_ENV: "development" };
try {
  await seedDevelopmentFixtures(getDb());
  console.log(
    "Development fixtures ready. See docs/features/property-domain.md for LOCAL ONLY login aliases.",
  );
} catch {
  console.error(
    "Development seed refused or failed. Check local environment guards and migrations; no credentials are logged.",
  );
  process.exitCode = 1;
} finally {
  await getDb().$disconnect();
}
