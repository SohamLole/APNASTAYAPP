import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { publicFixtureDb } from "../helpers/public-listings";
import {
  fillAdmissionForm,
  prepareAdmissionTerms,
} from "../helpers/admission-browser";
test.beforeAll(() => {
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
});
test.afterAll(async () => {
  // The public homepage suite starts with an empty catalog. Keep Admin stay history,
  // but remove only development fixture publications created by this suite. The
  // discovery suite explicitly recreates those listings through its guarded seed.
  const db = publicFixtureDb();
  try {
    await db.publicPropertyListing.deleteMany({
      where: { property: { isDevelopmentFixture: true } },
    });
  } finally {
    await db.$disconnect();
  }
});
let client = 140;
async function login(page: Page) {
  await page.context().setExtraHTTPHeaders({
    "x-real-ip": `198.51.100.${client}`,
    "x-forwarded-for": `198.51.100.${client++}`,
  });
  await page.goto("/login");
  await page.getByLabel("Email address").fill("2");
  await page.getByLabel("Password", { exact: true }).fill("2");
  await page.getByRole("button", { name: "Login", exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/, { timeout: 15000 });
}
for (const width of [1440, 1024, 768, 390]) {
  test(`Admin screens are accessible and fit at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await login(page);
    const db = publicFixtureDb();
    const tenant = await db.tenantProfile.findFirstOrThrow({
      where: { user: { email: "dev-3@example.invalid" } },
    });
    await db.$disconnect();
    for (const [name, route] of [
      ["dashboard", "/admin"],
      ["occupancy", "/admin/occupancy"],
      ["tenants", "/admin/tenants"],
      ["profile", `/admin/tenants/${tenant.id}`],
      ["bookings", "/admin/bookings"],
    ]) {
      await page.goto(route);
      await expect(page.locator(".portal-context")).toContainText(
        "DEV APNASTAY Baner 1",
      );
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
        path: test.info().outputPath(`prompt4-${name}-${width}.png`),
        fullPage: true,
      });
    }
  });
}
test("dashboard uses fixture occupancy and implemented quick actions", async ({
  page,
}) => {
  await login(page);
  for (const [state, count] of [
    ["OCCUPIED", "2"],
    ["VACANT", "4"],
    ["RESERVED", "2"],
    ["MAINTENANCE", "1"],
    ["UNAVAILABLE", "1"],
  ])
    await expect(page.getByTestId(`count-${state}`)).toHaveText(count);
  await expect(
    page.getByRole("heading", { name: "Today", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /DEV Resident Kabir/ }),
  ).toBeVisible();
  await page.getByRole("link", { name: /View occupancy/ }).click();
  await expect(page).toHaveURL(/\/admin\/occupancy$/);
});
test("bed map supports buildings, floors, filters, keyboard and a private details drawer", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin/occupancy");
  await page
    .getByRole("combobox", { name: "Building", exact: true })
    .selectOption({ label: "Development building B" });
  await expect(page.getByRole("heading", { name: "Room 301" })).toBeVisible();
  await page
    .getByRole("combobox", { name: "Building", exact: true })
    .selectOption({ label: "Development building A" });
  await page.getByRole("button", { name: "Second floor", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Room 201" })).toBeVisible();
  await page.getByRole("button", { name: "First floor", exact: true }).click();
  await page.getByRole("button", { name: "Vacant", exact: true }).click();
  await expect(page.getByRole("button", { name: /Room 101, Bed/ })).toHaveCount(
    0,
  );
  const bed = page.getByRole("button", {
    name: "Room 102, Bed A, Vacant",
    exact: true,
  });
  await bed.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Ready for a resident" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(bed).toBeFocused();
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page
    .getByRole("button", { name: "Room 101, Bed B1, Occupied", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("Dev Tenant");
  await expect(page.getByRole("dialog")).not.toContainText(
    /Aadhaar|PAN|example.invalid|phone/i,
  );
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze())
      .violations,
  ).toEqual([]);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel("Room search").fill("103");
  await expect(
    page.getByRole("button", { name: "Room 103, Bed B, Maintenance" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("invite, activate, book, confirm, check in and check out on mobile", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.goto("/admin/tenants/invite");
  await page.getByRole("button", { name: "Send invitation" }).click();
  expect(
    await page
      .getByLabel("Full name")
      .evaluate((input: HTMLInputElement) => input.validity.valueMissing),
  ).toBe(true);
  await expect(page).toHaveURL(/\/admin\/tenants\/invite$/);
  const name = "FICTIONAL Browser Resident",
    email = `browser-${randomUUID()}@example.invalid`;
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email", { exact: false }).fill(email);
  await page.getByRole("button", { name: "Send invitation" }).click();
  await expect(page).toHaveURL(/\/admin\/tenants\?status=pending/);
  await page.getByLabel("Search", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Apply filters" }).click();
  await page.getByRole("link", { name, exact: true }).click();
  await expect(
    page.getByText("Pending · No identity verification recorded."),
  ).toBeVisible();
  const mail = readdirSync(".local/mail")
    .map((file) => JSON.parse(readFileSync(`.local/mail/${file}`, "utf8")))
    .find((item) => item.to === email);
  const token = /#token=([A-Za-z0-9_-]+)/.exec(mail.text)![1];
  await prepareAdmissionTerms(token);
  const residentContext = await browser.newContext({
    extraHTTPHeaders: { "x-real-ip": "198.51.100.199" },
  });
  const residentPage = await residentContext.newPage();
  await residentPage.goto(`http://localhost:3100/activate#token=${token}`);
  await fillAdmissionForm(residentPage);
  await residentPage
    .getByLabel("Choose your password")
    .fill("FICTIONAL resident-chosen long passphrase");
  await residentPage
    .getByRole("button", { name: "Submit form, agree & activate account" })
    .click();
  await expect(residentPage.getByRole("status")).toContainText(
    "Your account is activated.",
  );
  await residentContext.close();
  await page.goto("/admin/bookings/new");
  await page
    .getByLabel("Requested room type")
    .selectOption({ label: "Double Sharing" });
  await page.getByLabel("Resident / invitation").selectOption({ label: name });
  await page
    .getByLabel("Available bed (optional)")
    .selectOption({ label: "Development building A / First floor / 102 · A" });
  await page
    .getByRole("button", { name: "Create booking", exact: true })
    .click();
  await expect(page).toHaveURL(/\/admin\/bookings$/);
  await page.getByLabel("Search", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Apply filters" }).click();
  await page.getByText(`Manage booking for ${name}`).click();
  await page
    .getByRole("button", { name: "Confirm booking", exact: true })
    .click();
  await expect(page.locator(".booking-summary .admin-status")).toHaveText(
    "Confirmed",
  );
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(page.locator(".booking-summary .admin-status")).toHaveText(
    "Checked in",
  );
  await page.getByRole("link", { name: /Open stay \/ checkout/ }).click();
  await page
    .locator("summary")
    .filter({ hasText: "Complete checkout" })
    .click();
  await page
    .getByRole("button", { name: "Complete checkout", exact: true })
    .click();
  await expect(page.locator(".section-heading .admin-status")).toHaveText(
    "Checked out",
  );
  await page.goto("/admin/occupancy");
  await expect(
    page.getByRole("button", { name: "Room 102, Bed A, Vacant", exact: true }),
  ).toBeVisible();
});
test("inventory forms create and edit without allowing scope tampering", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin/occupancy/manage");
  await page.getByLabel("Building name").fill("FICTIONAL Browser Annex");
  await page.getByLabel("Building code").fill("BROWSER-ANNEX");
  await page.getByRole("button", { name: "Create building" }).click();
  await expect(page.getByRole("status")).toContainText("Saved successfully");
  await page
    .getByRole("combobox", { name: "Record", exact: true })
    .selectOption({ label: "FICTIONAL Browser Annex" });
  await page.getByLabel("Building name").fill("FICTIONAL Browser Annex Edited");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(
    page
      .getByRole("combobox", { name: "Record", exact: true })
      .locator("option"),
  ).toContainText([
    "Create new",
    "Development building A",
    "FICTIONAL Browser Annex Edited",
    "Development building B",
  ]);
  const db = publicFixtureDb();
  const foreignRoom = await db.room.findFirstOrThrow({
    where: { floor: { building: { property: { ownershipType: "PARTNER" } } } },
  });
  await db.$disconnect();
  const response = await page.request.post("/api/admin/operations", {
    headers: { origin: "http://localhost:3100" },
    data: {
      action: "bed.save",
      roomId: foreignRoom.id,
      bedCode: "INTRUSION",
      sortOrder: 0,
      status: "VACANT",
    },
  });
  expect(response.status()).toBe(404);
});

test("a stale booking action shows an actionable transition error and foreign resident URLs stay private", async ({
  page,
}) => {
  await login(page);
  await page.goto("/admin/bookings?q=DEV+Resident+Tara");
  await page.getByText("Manage booking for DEV Resident Tara").click();
  const db = publicFixtureDb();
  const booking = await db.booking.findFirstOrThrow({
    where: {
      tenancy: {
        tenant: { user: { email: "dev-resident-tara@example.invalid" } },
      },
    },
  });
  const other = await db.tenantProfile.findFirstOrThrow({
    where: { user: { email: "e2e-tenant@example.invalid" } },
  });
  await db.$disconnect();
  const response = await page.request.post("/api/admin/operations", {
    headers: { origin: "http://localhost:3100" },
    data: { action: "booking.transition", id: booking.id, status: "CANCELLED" },
  });
  expect(response.ok()).toBe(true);
  await page
    .getByRole("button", { name: "Confirm booking", exact: true })
    .click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "This booking cannot move to that state." }),
  ).toBeVisible();
  const detail = await page.goto(`/admin/tenants/${other.id}`);
  // Next's documented notFound response is 200 after streaming has begun.
  // The safe fallback, noindex and absence of foreign content are mandatory.
  expect([200, 404]).toContain(detail?.status());
  await expect(
    page.getByRole("heading", { name: "Record unavailable", exact: true }),
  ).toBeVisible();
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute(
    "content",
    /noindex/,
  );
  await expect(page.locator("body")).not.toContainText(
    "e2e-tenant@example.invalid",
  );
});
