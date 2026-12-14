import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";

if (
  !process.env.TEST_DATABASE_URL ||
  !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith("_test") ||
  process.env.TEST_DATABASE_URL === process.env.DATABASE_URL
) {
  throw new Error(
    "E2E requires a separate disposable TEST_DATABASE_URL ending in _test.",
  );
}
export default defineConfig({
  testDir: "./e2e",
  outputDir: "../.local/artifacts/playwright/results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45000,
  globalSetup: "./e2e/setup.ts",
  reporter: [
    ["list"],
    [
      "html",
      { open: "never", outputFolder: "../.local/artifacts/playwright/report" },
    ],
  ],
  use: {
    baseURL: "http://localhost:3100",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
    },
  ],
  webServer: {
    command: "node node_modules/next/dist/bin/next dev --port 3100",
    cwd: "..",
    url: "http://localhost:3100",
    reuseExistingServer: false,
    timeout: 120000,
    env: {
      APNASTAY_E2E_OUTPUT: "1",
      APNASTAY_DEV_LOGIN_ENABLED: "true",
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      APP_URL: "http://localhost:3100",
      EMAIL_PROVIDER: "development",
      DOCUMENT_SCANNER: "development-fixture",
      TRUSTED_PROXY_IP_HEADER: "x-real-ip",
    },
  },
});
