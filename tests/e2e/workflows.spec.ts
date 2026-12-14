import { test, expect as baseExpect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { publicFixtureDb } from "../helpers/public-listings";
import { fictionalPdf } from "../../src/domain/documents/validation";
// Multi-step lifecycles include cold Next.js route compilation on this local
// Windows runtime. Keep assertions intact, using the existing login allowance.
const expect = baseExpect.configure({ timeout: 15000 });
test.setTimeout(90000);
async function resetLimits() {
  const db = publicFixtureDb();
  try {
    await db.rateLimitBucket.deleteMany({
      where: {
        key: {
          in: ["1", "2", "3", "4", "5"].map((a) =>
            createHmac("sha256", process.env.AUTH_SECRET!)
              .update("login-email:dev-" + a + "@example.invalid")
              .digest("hex"),
          ),
        },
      },
    });
  } finally {
    await db.$disconnect();
  }
}
test.beforeAll(async () => {
  execFileSync(
    process.execPath,
    [
      "--conditions=react-server",
      "--import",
      "tsx",
      "scripts/setup/dev-seed.ts",
    ],
    {
      env: {
        ...process.env,
        NODE_ENV: "test",
        DATABASE_URL: process.env.TEST_DATABASE_URL,
        APP_URL: "http://localhost:3100",
        APNASTAY_DEV_LOGIN_ENABLED: "true",
      },
      stdio: "pipe",
    },
  );
  await resetLimits();
});
test.afterAll(resetLimits);
let client = 210;
async function login(page: Page, alias = "2") {
  await page.context().setExtraHTTPHeaders({
    "x-real-ip": `198.51.100.${client}`,
    "x-forwarded-for": `198.51.100.${client++}`,
  });
  await page.goto("/login");
  await page.getByLabel("Email address").fill(alias);
  await page.getByLabel("Password", { exact: true }).fill(alias);
  await page.getByRole("button", { name: "Login", exact: true }).click();
  const portals: Record<string, string> = {
    "1": "super-admin",
    "2": "admin",
    "3": "tenant",
    "4": "partner",
    "5": "corporate",
  };
  await expect(page).toHaveURL(new RegExp("/" + portals[alias] + "$"), {
    timeout: 15000,
  });
}
for (const width of [1440, 390])
  test(
    "Prompt 6 modules are accessible and fit at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await login(page);
      for (const route of [
        "maintenance",
        "complaints",
        "requests",
        "notices",
        "staff",
        "documents",
      ]) {
        await page.goto("/admin/" + route);
        await expect(page.locator("h1")).toBeVisible();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        expect(
          (
            await new AxeBuilder({ page })
              .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
              .analyze()
          ).violations,
        ).toEqual([]);
        await page.screenshot({
          path: test.info().outputPath(`prompt6-${route}-${width}.png`),
          fullPage: true,
        });
      }
    },
  );
for (const width of [1440, 390])
  test(
    "maintenance create assign schedule resolve and close at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await login(page);
      const title = "Browser maintenance " + randomUUID();
      await page.goto("/admin/maintenance/new");
      await page
        .getByRole("textbox", { name: "Title", exact: true })
        .fill(title);
      await page
        .getByRole("textbox", { name: "Description", exact: true })
        .fill("Fictional fan repair");
      await page
        .getByRole("button", { name: "Create request", exact: true })
        .click();
      await expect(page).toHaveURL(/\/admin\/maintenance\/[a-f0-9-]+$/);
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      await page.getByText("Assignment and priority", { exact: true }).click();
      await page
        .getByRole("combobox", { name: "Assigned staff", exact: true })
        .selectOption({ label: "Dev Maintenance Staff" });
      await page
        .getByRole("button", { name: "Save assignment", exact: true })
        .click();
      await expect(
        page.locator("dd").filter({ hasText: "Dev Maintenance Staff" }),
      ).toBeVisible();
      await page.getByText("Schedule maintenance", { exact: true }).click();
      await page.getByLabel("Visit date and time").fill("2026-10-01T10:00");
      await page
        .getByRole("button", { name: "Save schedule", exact: true })
        .click();
      await expect(
        page.locator("dd").filter({ hasText: "1 Oct 2026" }),
      ).toBeVisible();
      for (const status of ["SCHEDULED", "IN_PROGRESS"]) {
        await page.getByLabel("Next status").selectOption(status);
        await page
          .getByRole("button", { name: "Update status", exact: true })
          .click();
        await expect(
          page
            .getByLabel("Next status")
            .locator("option[value='" + status + "']"),
        ).toHaveCount(0);
      }
      await page.getByLabel(/^Message/).fill("Fictional technician update");
      await page
        .getByRole("button", { name: "Add update", exact: true })
        .click();
      await expect(page.locator(".operation-timeline")).toContainText(
        "Fictional technician update",
      );
      await page.getByLabel("Next status").selectOption("RESOLVED");
      await page
        .getByLabel("Resolution / reason")
        .fill("Fan repaired and checked.");
      await page
        .getByRole("button", { name: "Update status", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Resolution / decision" }),
      ).toBeVisible();
      await page.getByLabel("Next status").selectOption("CLOSED");
      await page
        .getByRole("button", { name: "Update status", exact: true })
        .click();
      await expect(page.getByLabel("Next status")).toHaveCount(0);
      const db = publicFixtureDb();
      try {
        const assignment = await db.propertyAdminAssignment.findFirstOrThrow({
          where: { user: { email: "dev-2@example.invalid" } },
        });
        const count = await db.operationalRequest.count({
          where: {
            propertyId: assignment.propertyId,
            kind: "MAINTENANCE",
            status: {
              notIn: [
                "RESOLVED",
                "CLOSED",
                "CANCELLED",
                "COMPLETED",
                "REJECTED",
              ],
            },
          },
        });
        await page.goto("/admin");
        await expect(
          page
            .locator(".attention-links a")
            .filter({ hasText: "Open maintenance" })
            .locator("strong"),
        ).toHaveText(String(count));
      } finally {
        await db.$disconnect();
      }
    },
  );
test("complaint private notes and tenant-visible response stay separated", async ({
  page,
  browser,
}) => {
  await login(page);
  await page.goto("/admin/complaints/new");
  await page
    .getByRole("textbox", { name: "Title", exact: true })
    .fill("Private browser complaint");
  await page
    .getByRole("textbox", { name: "Description", exact: true })
    .fill("Fictional cleanliness concern.");
  const db = publicFixtureDb();
  let stay: string;
  try {
    stay = (
      await db.tenancy.findFirstOrThrow({
        where: {
          tenant: { user: { email: "dev-3@example.invalid" } },
          property: { code: "DEV-RESIDENCE-0" },
        },
      })
    ).id;
  } finally {
    await db.$disconnect();
  }
  await page
    .getByRole("combobox", {
      name: "Resident requesting help (optional)",
      exact: true,
    })
    .selectOption(stay);
  await page
    .getByRole("button", { name: "Create request", exact: true })
    .click();
  await expect(page).toHaveURL(/\/complaints\/[a-f0-9-]+$/);
  const id = page.url().split("/").at(-1)!;
  await page.getByLabel(/^Message/).fill("BROWSER_INTERNAL_SENTINEL");
  await page.getByRole("button", { name: "Add update", exact: true }).click();
  await expect(page.locator(".operation-timeline")).toContainText(
    "BROWSER_INTERNAL_SENTINEL",
  );
  await page.getByLabel(/^Visibility/).selectOption("TENANT_VISIBLE");
  await page.getByLabel(/^Message/).fill("We will inspect the common area.");
  await page.getByRole("button", { name: "Add update", exact: true }).click();
  await expect(page.locator(".operation-timeline")).toContainText(
    "We will inspect",
  );
  await page.getByLabel("Next status").selectOption("UNDER_REVIEW");
  await page
    .getByRole("button", { name: "Update status", exact: true })
    .click();
  await expect(
    page.getByLabel("Next status").locator('option[value="RESOLVED"]'),
  ).toHaveCount(1);
  await page.getByLabel("Next status").selectOption("RESOLVED");
  await page.getByLabel("Resolution / reason").fill("Inspection completed.");
  await page
    .getByRole("button", { name: "Update status", exact: true })
    .click();
  const context = await browser.newContext();
  try {
    const tenant = await context.newPage();
    await login(tenant, "3");
    const r = await tenant.request.get(
      "/api/tenant/operations?kind=COMPLAINT&id=" + id,
    );
    expect(r.ok()).toBe(true);
    const body = await r.text();
    expect(body).not.toContain("BROWSER_INTERNAL_SENTINEL");
    expect(body).toContain("We will inspect");
    await expect(tenant.locator("body")).not.toContainText(
      "BROWSER_INTERNAL_SENTINEL",
    );
  } finally {
    await context.close();
  }
});
test("mobile notice draft publishes only the selected room snapshot and archives", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await login(page);
  const db = publicFixtureDb();
  let roomId: string, tenantId: string;
  try {
    const a = await db.bedAssignment.findFirstOrThrow({
      where: {
        endsOn: null,
        tenancy: { tenant: { user: { email: "dev-3@example.invalid" } } },
      },
      include: { bed: true, tenancy: true },
    });
    roomId = a.bed.roomId;
    tenantId = a.tenancy.tenantId;
  } finally {
    await db.$disconnect();
  }
  await page.goto("/admin/notices/new");
  await page
    .getByRole("textbox", { name: "Title", exact: true })
    .fill("Browser room announcement");
  await page.getByLabel("Notice body").fill("Fictional room inspection.");
  await page
    .getByRole("combobox", { name: "Audience", exact: true })
    .selectOption("ROOM");
  await page.getByLabel("Audience room").selectOption(roomId);
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page).toHaveURL(/\/notices\/[a-f0-9-]+$/);
  await page
    .getByRole("button", { name: "Publish notice", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Publication recipients (1)",
      exact: true,
    }),
  ).toBeVisible();
  const inspect = publicFixtureDb();
  try {
    const rows = await inspect.noticeRecipient.findMany({
      where: { noticeId: page.url().split("/").at(-1) },
    });
    expect(rows.map((r) => r.tenantId)).toEqual([tenantId]);
  } finally {
    await inspect.$disconnect();
  }
  await page.locator("summary").filter({ hasText: "Archive notice" }).click();
  await page
    .getByRole("button", { name: "Archive notice", exact: true })
    .click();
  await expect(page.locator(".status-archived")).toBeVisible();
});
test("requests and staff can be reviewed and updated without creating staff logins", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin/staff/new");
  const name = "Browser staff " + randomUUID();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await page.getByLabel("Staff role").selectOption("SECURITY");
  await page.getByRole("button", { name: "Add staff", exact: true }).click();
  await expect(page).toHaveURL(/\/staff\/[a-f0-9-]+$/);
  await page.getByLabel("Employment status").selectOption("INACTIVE");
  const staffSaved = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/admin/workflows") &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Save staff", exact: true }).click();
  expect((await staffSaved).ok()).toBe(true);
  await page.reload();
  await expect(page.getByLabel("Employment status")).toHaveValue("INACTIVE");
  await page.goto("/admin/requests/new");
  await page
    .getByRole("textbox", { name: "Title", exact: true })
    .fill("Browser room change");
  await page
    .getByRole("textbox", { name: "Description", exact: true })
    .fill("Fictional room-change request");
  await page.getByLabel("Request type").selectOption("ROOM_CHANGE");
  await page
    .getByRole("button", { name: "Create request", exact: true })
    .click();
  await expect(page).toHaveURL(/\/requests\/[a-f0-9-]+$/);
  for (const status of ["UNDER_REVIEW", "APPROVED", "IN_PROGRESS"]) {
    await page.getByLabel("Next status").selectOption(status);
    await page
      .getByRole("button", { name: "Update status", exact: true })
      .click();
    await expect(
      page.getByLabel("Next status").locator("option[value='" + status + "']"),
    ).toHaveCount(0);
  }
  await page.getByLabel("Next status").selectOption("COMPLETED");
  await page
    .getByLabel("Resolution / reason")
    .fill("Request handled through operations.");
  await page
    .getByRole("button", { name: "Update status", exact: true })
    .click();
  await expect(page.getByLabel("Next status")).toHaveCount(0);
});
test("private document upload pending scan mock access bad file and foreign denial", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin/documents");
  const filename = "browser-" + randomUUID() + ".pdf";
  await page.getByLabel(/^File/).setInputFiles({
    name: filename,
    mimeType: "application/pdf",
    buffer: fictionalPdf,
  });
  await page
    .getByRole("button", { name: "Upload document", exact: true })
    .click();
  const row = page.locator(".document-row").filter({ hasText: filename });
  await expect(row).toBeVisible();
  await expect(row.getByText("Pending scan", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: "Request scan" }).click();
  await expect(row.getByRole("link", { name: "Download" })).toBeVisible();
  const download = page.waitForEvent("download");
  await row.getByRole("link", { name: "Download" }).click();
  expect((await download).suggestedFilename()).toBe(filename);
  await page.getByLabel(/^File/).setInputFiles({
    name: "bad.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("<html>bad</html>"),
  });
  await page
    .getByRole("button", { name: "Upload document", exact: true })
    .click();
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "contents do not match",
  );
  const db = publicFixtureDb();
  try {
    const p = await db.property.findFirstOrThrow({
        where: { code: { not: "DEV-RESIDENCE-0" } },
      }),
      a = await db.user.findUniqueOrThrow({
        where: { email: "dev-2@example.invalid" },
      });
    const foreign = await db.document.create({
      data: {
        propertyId: p.id,
        uploadedBy: a.id,
        provider: "LOCAL_DEVELOPMENT",
        storageKey: randomUUID(),
        filename: "foreign.pdf",
        mediaType: "application/pdf",
        size: 100,
        sha256: "0".repeat(64),
        category: "PROPERTY_DOCUMENT",
      },
    });
    expect(
      (await page.request.get("/api/admin/documents/" + foreign.id)).status(),
    ).toBe(404);
  } finally {
    await db.$disconnect();
  }
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe(
    "BODY",
  );
});
for (const alias of ["1", "3", "4", "5"])
  test(
    "role " + alias + " cannot access the six new Admin modules",
    async ({ page }) => {
      await login(page, alias);
      for (const path of [
        "maintenance",
        "complaints",
        "requests",
        "notices",
        "staff",
        "documents",
      ]) {
        await page.goto("/admin/" + path);
        await expect(page).toHaveURL(/\/access-denied$/);
      }
    },
  );
