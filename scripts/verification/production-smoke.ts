// Local HTTPS validation against a disposable test database; no SMTP delivery.
import "dotenv/config";
import fs from "node:fs";
import https from "node:https";
import http from "node:http";
import { spawn, execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import {
  publicFixtureDb,
  createPublicFixtures,
} from "../../tests/helpers/public-listings";

const db = publicFixtureDb();
const fixture = await createPublicFixtures(db);
fs.mkdirSync(".local/logs", { recursive: true });
const log = fs.openSync(".local/logs/property-production-smoke.log", "w");
const env = {
  ...process.env,
  NODE_ENV: "production" as const,
  APNASTAY_DEV_LOGIN_ENABLED: "false",
  DATABASE_URL: process.env.TEST_DATABASE_URL,
  APP_URL: "https://localhost:3443",
  EMAIL_PROVIDER: "smtp",
  EMAIL_FROM: "smoke@example.invalid",
  SMTP_HOST: "localhost",
  SMTP_PORT: "2465",
  SMTP_USER: "FICTIONAL_SMOKE_ONLY",
  SMTP_PASSWORD: "FICTIONAL_SMOKE_ONLY",
  TRUSTED_PROXY_IP_HEADER: "x-real-ip",
};
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "--port", "3200"],
  { windowsHide: true, stdio: ["ignore", log, log], env },
);
const proxy = https.createServer(
  {
    key: fs.readFileSync(".local/tls/key.pem"),
    cert: fs.readFileSync(".local/tls/cert.pem"),
  },
  (request, response) => {
    const upstream = http.request(
      {
        hostname: "127.0.0.1",
        port: 3200,
        path: request.url,
        method: request.method,
        headers: {
          ...request.headers,
          "x-real-ip": "127.0.0.1",
          "x-forwarded-proto": "https",
        },
      },
      (incoming) => {
        response.writeHead(incoming.statusCode!, incoming.headers);
        incoming.pipe(response);
      },
    );
    upstream.on("error", () => {
      if (!response.destroyed) {
        if (!response.headersSent) response.writeHead(502);
        response.end();
      }
    });
    request.pipe(upstream);
  },
);
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
try {
  await new Promise<void>((resolve) =>
    proxy.listen(3443, "127.0.0.1", resolve),
  );
  let ready = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      if ((await fetch("http://localhost:3200")).ok) {
        ready = true;
        break;
      }
    } catch {
      /* Wait for this owned server. */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert(ready, "Production server did not become ready");
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const state = window as unknown as { violations: string[] };
    state.violations = [];
    document.addEventListener("securitypolicyviolation", (e) =>
      state.violations.push(
        JSON.stringify({
          route: location.pathname,
          directive: e.violatedDirective,
          blocked: e.blockedURI,
          source: e.sourceFile,
          line: e.lineNumber,
        }),
      ),
    );
  });
  const violations: string[] = [];
  for (const route of ["/", "/pg", `/pg/${fixture.prefix}-partner-0`]) {
    const response = await page.goto(`https://localhost:3443${route}`);
    assert.equal(response?.status(), 200);
    const csp = response!.headers()["content-security-policy"];
    assert(
      csp.includes("'nonce-") &&
        !csp.includes("unsafe-inline") &&
        !csp.includes("unsafe-eval"),
    );
    assert(response!.headers()["strict-transport-security"]);
    assert(!(await response!.text()).includes("PRIVATE TEST STREET ADDRESS"));
    assert.equal(
      await page.locator(".visual-dev-note, .foundation-note").count(),
      0,
    );
    violations.push(
      ...(await page.evaluate(
        () => (window as unknown as { violations: string[] }).violations,
      )),
    );
  }
  await page.goto("https://localhost:3443/pg");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Filters & sort" }).click();
  await page
    .getByRole("dialog")
    .getByLabel("Available now", { exact: true })
    .check();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Apply filters" })
    .click();
  await page.waitForURL("**/pg?available=true");
  assert((await page.locator(".pg-results .property-tile").count()) > 0);
  violations.push(
    ...(await page.evaluate(
      () => (window as unknown as { violations: string[] }).violations,
    )),
  );
  const privateResponse = await page.goto(
    "https://localhost:3443/pg/dev-residence-1",
  );
  assert.equal(privateResponse?.status(), 404);
  await page.goto("https://localhost:3443/login");
  assert.equal(
    await page.getByText("Development accounts", { exact: true }).count(),
    0,
  );
  assert(!(await page.content()).includes("Super Admin · 2"));
  const credentials = [
    { email: "1", password: "1" },
    {
      email: "dev-1@example.invalid",
      password: createHmac("sha256", process.env.AUTH_SECRET!)
        .update("apnastay-local-fixture-v1:1")
        .digest("base64url"),
    },
  ];
  for (const data of credentials) {
    const response = await context.request.post(
      "https://localhost:3443/api/auth/sign-in/email",
      { headers: { origin: "https://localhost:3443" }, data },
    );
    assert.equal(response.status(), 401);
  }
  await page.getByLabel("Email address").fill("e2e-tenant@example.invalid");
  await page
    .getByLabel("Password", { exact: true })
    .fill("FICTIONAL browser-test passphrase only");
  await page.getByRole("button", { name: "Login", exact: true }).click();
  await page.waitForURL("**/tenant");
  const cookie = (await context.cookies()).find((c) =>
    c.name.includes("session_token"),
  );
  assert(cookie?.secure && cookie.httpOnly && cookie.sameSite === "Lax");
  await page.getByRole("button", { name: "Logout", exact: true }).click();
  await page.waitForURL("**/login");
  await page.getByLabel("Email address").fill("e2e-admin@example.invalid");
  await page
    .getByLabel("Password", { exact: true })
    .fill("FICTIONAL browser-test passphrase only");
  await page.getByRole("button", { name: "Login", exact: true }).click();
  await page.waitForURL("**/admin");
  for (const route of [
    "/admin",
    "/admin/occupancy",
    "/admin/tenants",
    "/admin/bookings",
    "/admin/payments",
    "/admin/payments/record",
    "/admin/payments/setup",
    "/admin/expenses",
    "/admin/bills-salaries",
    "/admin/maintenance",
    "/admin/complaints",
    "/admin/requests",
    "/admin/notices",
    "/admin/staff",
    "/admin/documents",
    "/admin/occupancy/manage",
  ]) {
    await page.goto(`https://localhost:3443${route}`);
    assert(
      (await page.locator(".portal-context").innerText()).includes(
        "FICTIONAL E2E PROPERTY",
      ),
    );
    assert.equal(
      await page.getByRole("combobox", { name: /property/i }).count(),
      0,
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    violations.push(
      ...(await page.evaluate(
        () => (window as unknown as { violations: string[] }).violations,
      )),
    );
  }
  await page.getByLabel("Building name").fill("FICTIONAL HTTPS smoke building");
  await page.getByLabel("Building code").fill(`SMOKE-${Date.now()}`);
  await page
    .getByRole("button", { name: "Create building", exact: true })
    .click();
  await page      
    .getByRole("status")
    .filter({ hasText: "Saved successfully." })
    .waitFor();
  await page.goto("https://localhost:3443/admin/expenses/new");
  await page.getByLabel("Amount (INR rupees)").fill("12.50");
  await page.getByLabel("Expense category").selectOption("SUPPLIES");
  await page
    .getByLabel("Vendor / payee")
    .fill("FICTIONAL HTTPS finance supplier");
  await page
    .getByRole("textbox", { name: "Description", exact: true })
    .fill("Fictional CSP expense check");
  await page.getByRole("button", { name: "Save expense", exact: true }).click();
  await page.waitForURL("**/admin/expenses");
  assert(
    (await page.locator("main").innerText()).includes(
      "FICTIONAL HTTPS finance supplier",
    ),
  );
  violations.push(
    ...(await page.evaluate(
      () => (window as unknown as { violations: string[] }).violations,
    )),
  );
  await page.goto("https://localhost:3443/admin/maintenance/new");
  await page
    .getByRole("textbox", { name: "Title", exact: true })
    .fill("FICTIONAL HTTPS repair");
  await page
    .getByRole("textbox", { name: "Description", exact: true })
    .fill("Fictional repair to verify the production workflow.");
  await page
    .getByRole("button", { name: "Create request", exact: true })
    .click();
  await page.waitForURL(/\/admin\/maintenance\/[a-f0-9-]+$/);
  assert(
    await page
      .getByRole("heading", { name: "FICTIONAL HTTPS repair" })
      .isVisible(),
  );
  violations.push(
    ...(await page.evaluate(
      () => (window as unknown as { violations: string[] }).violations,
    )),
  );
  await page.goto("https://localhost:3443/admin/documents");
  assert(
    await page.getByRole("button", { name: "Upload document" }).isDisabled(),
  );
  assert(
    (await page.locator("main").innerText()).includes(
      "Private production storage is not configured",
    ),
  );
  violations.push(
    ...(await page.evaluate(
      () => (window as unknown as { violations: string[] }).violations,
    )),
  );
  await page.getByRole("button", { name: "Logout", exact: true }).click();
  await page.waitForURL("**/login");
  violations.push(
    ...(await page.evaluate(
      () => (window as unknown as { violations: string[] }).violations,
    )),
  );
  assert.deepEqual(violations, []);
  const invalid = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--port", "3201"],
    {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...env, APNASTAY_DEV_LOGIN_ENABLED: "true" },
    },
  );
  let output = "";
  invalid.stdout.on("data", (chunk) => {
    output += chunk;
  });
  invalid.stderr.on("data", (chunk) => {
    output += chunk;
  });
  const code = await new Promise<number | null>((resolve, reject) => {
    const timeout = setTimeout(() => {
      invalid.kill();
      reject(new Error("Production flag startup guard timed out"));
    }, 15000);
    invalid.on("exit", (value) => {
      clearTimeout(timeout);
      resolve(value);
    });
  });
  assert.notEqual(code, 0);
  assert(output.includes("APNASTAY_DEV_LOGIN_ENABLED"));
  console.log(
    "Production HTTPS smoke passed: public routes, Admin operations, finance and workflow routes, inventory save, exact expense entry and maintenance creation, production document uploads disabled, strict nonce CSP, secure resident/Admin login/logout, fixture and alias exclusion, startup flag rejection. SMTP was not exercised.",
  );
} finally {
  if (browser) await browser.close();
  proxy.closeAllConnections();
  await new Promise<void>((resolve) => proxy.close(() => resolve()));
  if (server.pid) {
    if (process.platform === "win32")
      execFileSync("taskkill.exe", ["/PID", String(server.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
    else server.kill();
  }
  fs.closeSync(log);
  await fixture.cleanup();
  await db.$disconnect();
}
