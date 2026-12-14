import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { publicFixtureDb } from "../helpers/public-listings";
async function resetFixtureLoginLimits() {
  const db = publicFixtureDb();
  try {
    // Other browser suites share the development aliases. Isolate their login
    // counters in this disposable database; production rate limiting stays enabled.
    const keys = ["2", "3", "4", "5"].map((alias) =>
      createHmac("sha256", process.env.AUTH_SECRET!)
        .update(`login-email:dev-${alias}@example.invalid`)
        .digest("hex"),
    );
    await db.rateLimitBucket.deleteMany({ where: { key: { in: keys } } });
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
  await resetFixtureLoginLimits();
});
test.afterAll(async () => {
  await resetFixtureLoginLimits();
  const db = publicFixtureDb();
  try {
    await db.publicPropertyListing.deleteMany({
      where: { property: { isDevelopmentFixture: true } },
    });
  } finally {
    await db.$disconnect();
  }
});
let client = 180;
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
    "2": "admin",
    "3": "tenant",
    "4": "partner",
    "5": "corporate",
  };
  await expect(page).toHaveURL(new RegExp(`/${portals[alias]}$`), {
    timeout: 15000,
  });
}
for (const width of [1440, 390])
  test(`finance screens are accessible and fit at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await login(page);
    for (const [name, path] of [
      ["payments", "/admin/payments"],
      ["expenses", "/admin/expenses"],
      ["bills", "/admin/bills-salaries"],
      ["record", "/admin/payments/record"],
      ["agreements", "/admin/payments/setup"],
    ]) {
      await page.goto(path);
      await expect(page.locator("h1")).toBeVisible();
      await expect(
        page.getByRole("combobox", { name: /property/i }),
      ).toHaveCount(0);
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
        path: test.info().outputPath(`prompt5-${name}-${width}.png`),
        fullPage: true,
      });
    }
  });
test("admin generates rent, records split corporate payment, allocates it, opens a receipt and sees balances update", async ({
  page,
}) => {
  await login(page);
  const db = publicFixtureDb();
  try {
    const p = await db.propertyAdminAssignment.findFirstOrThrow({
      where: { user: { email: "dev-2@example.invalid" } },
    });
    const invoices = await db.invoice.findMany({
      where: {
        propertyId: p.propertyId,
        type: "RENT",
        billingAccount: { corporateAccountId: { not: null } },
        balance: { outstandingPaise: { gte: 10000n } },
      },
      include: {
        billingAccount: { include: { corporateAccount: true } },
        balance: true,
      },
      take: 2,
      orderBy: { dueDate: "asc" },
    });
    expect(invoices.length).toBe(2);
    await page.goto("/admin/payments/setup");
    await page
      .getByRole("button", { name: "Generate rent", exact: true })
      .click();
    await expect(page.getByRole("status").first()).toContainText(
      "invoices created",
    );
    await page.goto("/admin/payments/record");
    await page
      .getByRole("combobox", { name: "Payer", exact: true })
      .selectOption(invoices[0].billingAccountId);
    await page
      .getByLabel("Amount (INR rupees)", { exact: true })
      .fill("150.01");
    await page.getByLabel("Payment method").selectOption("BANK_TRANSFER");
    await page
      .getByLabel("Payment reference (optional)")
      .fill("DEV-E2E-CORPORATE");
    await page
      .getByLabel(`Allocate to ${invoices[0].invoiceNumber}`, { exact: true })
      .fill("100.01");
    await page
      .getByLabel(`Allocate to ${invoices[1].invoiceNumber}`, { exact: true })
      .fill("50");
    await page
      .getByRole("button", { name: "Record payment", exact: true })
      .click();
    await page.getByRole("link", { name: "Open receipt", exact: true }).click();
    await expect(page.locator("article")).toContainText("ADMIN RECORDED");
    await expect(page.locator("article")).toContainText(
      "DEV Corporate Account",
    );
    await expect(page.locator("article")).toContainText("₹150.01");
    expect(
      (
        await db.invoiceBalance.findUniqueOrThrow({
          where: { invoiceId: invoices[0].id },
        })
      ).outstandingPaise,
    ).toBe(invoices[0].balance!.outstandingPaise - 10001n);
    await page
      .getByRole("link", { name: invoices[0].invoiceNumber, exact: true })
      .click();
    await expect(page.locator("article")).toContainText("₹100.01");
    await page.goto("/admin");
    await expect(page.getByTestId("finance-collected")).toBeVisible();
    await expect(page.getByTestId("finance-outstanding")).toBeVisible();
  } finally {
    await db.$disconnect();
  }
});
test("admin adds an expense, adds and pays a bill, and reviews salary obligations", async ({
  page,
}) => {
  await login(page);
  const ref = `DEV-E2E-${randomUUID().slice(0, 8)}`;
  await page.goto("/admin/expenses/new");
  await page.getByLabel("Amount (INR rupees)").fill("125.50");
  await page.getByLabel("Expense category").selectOption("SUPPLIES");
  await page.getByLabel("Vendor / payee").fill(ref);
  await page
    .getByRole("textbox", { name: "Description", exact: true })
    .fill("Fictional maintenance supplies");
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(page).toHaveURL(/\/admin\/expenses$/);
  await expect(page.locator("tr").filter({ hasText: ref })).toContainText(
    "₹125.50",
  );
  await page.goto("/admin/bills-salaries/new");
  const bill = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Vendor or utility bill" }),
  });
  await bill.getByLabel("Amount (INR rupees)").fill("250.25");
  await bill.getByRole("textbox", { name: "Vendor", exact: true }).fill(ref);
  await bill.getByLabel("Bill category").selectOption("INTERNET");
  await bill
    .getByRole("textbox", { name: "Description", exact: true })
    .fill("Fictional monthly internet");
  await bill.getByRole("button", { name: "Create bill" }).click();
  await expect(page).toHaveURL(/\/admin\/bills-salaries$/);
  const row = page.locator("tr").filter({ hasText: ref });
  await row.getByText("Pay bill", { exact: true }).click();
  await row.getByRole("button", { name: "Record bill payment" }).click();
  await expect(row.locator(".admin-status")).toHaveText("Paid");
  await expect(
    page.getByRole("heading", { name: "Salary obligations" }),
  ).toBeVisible();
  await expect(
    page.locator("tr").filter({ hasText: "DEV Staff Meena" }),
  ).toContainText("₹18,000.00");
  await page.goto("/admin/payments");
  await expect(
    page.getByText("Net Operating Result", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/ROI unavailable/)).toBeVisible();
});
test("invoice and receipt views are print friendly, private and protected from ID tampering", async ({
  page,
}) => {
  await login(page);
  const db = publicFixtureDb();
  try {
    const invoice = await db.invoice.findFirstOrThrow({
      where: { property: { isDevelopmentFixture: true } },
    });
    const payment = await db.payment.findFirstOrThrow({
      where: { property: { isDevelopmentFixture: true } },
    });
    for (const path of [
      `/admin/payments/invoices/${invoice.id}`,
      `/admin/payments/receipts/${payment.id}`,
    ]) {
      await page.goto(path);
      await expect(page.locator("article")).toBeVisible();
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
            .analyze()
        ).violations,
      ).toEqual([]);
      await page.emulateMedia({ media: "print" });
      await expect(page.locator(".portal-header")).toBeHidden();
      await expect(page.locator("article")).toBeVisible();
      await page.emulateMedia({ media: "screen" });
      expect(await page.locator("article").innerText()).not.toMatch(
        /Aadhaar|\bPAN\b|emergency|identifierLast4/,
      );
    }
    const other = await db.property.create({
      data: { name: "FICTIONAL FOREIGN EMPTY", code: randomUUID() },
    });
    const user = await db.user.create({
      data: {
        name: "FOREIGN BILLING",
        email: `${randomUUID()}@example.invalid`,
        tenantProfile: {
          create: {
            billingAccount: { create: {} },
            tenancies: { create: { propertyId: other.id } },
          },
        },
      },
      include: { tenantProfile: { include: { billingAccount: true } } },
    });
    const foreign = await db.payment.create({
      data: {
        propertyId: other.id,
        payerBillingAccountId: user.tenantProfile!.billingAccount!.id,
        receiptNumber: `FOREIGN-${randomUUID()}`,
        amountPaise: 100n,
        method: "CASH",
        paymentDate: new Date(),
        receivedBy: payment.receivedBy,
      },
    });
    await page.goto(`/admin/payments/receipts/${foreign.id}`);
    await expect(page.locator("h1")).toContainText(
      /unavailable|not available|not found/i,
    );
    expect(await page.locator("body").innerText()).not.toContain(
      foreign.receiptNumber,
    );
    const response = await page.request.post("/api/admin/finance", {
      headers: { origin: "http://localhost:3100" },
      data: {
        key: randomUUID(),
        action: "payment.reverse",
        id: foreign.id,
        reason: "IDOR test",
      },
    });
    expect(response.status()).toBe(404);
  } finally {
    await db.$disconnect();
  }
});
for (const [alias, role] of [
  ["3", "tenant"],
  ["4", "partner"],
  ["5", "corporate"],
])
  test(`${role} users cannot open Admin finance`, async ({ page }) => {
    await login(page, alias);
    for (const path of [
      "/admin/payments",
      "/admin/expenses",
      "/admin/bills-salaries",
    ]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/access-denied$/);
    }
  });
